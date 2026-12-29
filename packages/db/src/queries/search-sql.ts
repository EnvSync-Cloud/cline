import { SQL, sql } from "drizzle-orm";
import { keyPlan, likeContains, likePrefix, likeWordPrefix, normalizeQuery } from "./search-match.js";

/**
 * Member visibility for issues. Keep this aligned with `canViewIssue`:
 * trashed rows are out; admins see the rest; everyone sees unteamed issues;
 * a team must be active and public, or the viewer is a member, or the team is
 * restricted and the viewer is a member of its parent.
 */
export function issueVisibilitySql(userId: string): SQL {
  return sql`i.trashed_at is null and (
    exists (select 1 from users viewer where viewer.id = ${userId}::uuid and viewer.role = 'admin')
    or i.team_id is null
    or exists (
      select 1 from teams tv
      where tv.id = i.team_id
        and tv.archived_at is null
        and (
          tv.visibility = 'public'
          or exists (select 1 from team_members tm where tm.team_id = tv.id and tm.user_id = ${userId}::uuid)
          or (
            tv.visibility = 'restricted'
            and tv.parent_team_id is not null
            and exists (select 1 from team_members ptm where ptm.team_id = tv.parent_team_id and ptm.user_id = ${userId}::uuid)
          )
        )
    )
  )`;
}

export function docAccessSql(userId: string): SQL {
  return sql`effective_doc_role(d.id, ${userId}::uuid) is not null`;
}

const DOC_FROM = sql`from docs d
  left join folders f on f.id = d.folder_id
  left join folders fp on fp.id = f.parent_id
  left join folders fg on fg.id = fp.parent_id`;

const DOC_FOLDER = sql`coalesce(nullif(concat_ws(' / ', fg.name, fp.name, f.name), ''), '')`;

function docSelect(snippet: SQL): SQL {
  return sql`select d.id::text as id, d.title as title, ${snippet} as snippet, ${DOC_FOLDER} as folder, d.updated_at as updated_at`;
}

function normalizedText(column: SQL): SQL {
  return sql`btrim(regexp_replace(${column}, '\\s+', ' ', 'g'))`;
}

function titlePrefixSql(column: SQL, starts: string, word: string): SQL {
  const normalized = normalizedText(column);
  return sql`(${normalized} ilike ${starts} escape '\\' or ${normalized} ilike ${word} escape '\\')`;
}

function folderPrefixSql(starts: string, word: string): SQL {
  return sql`(
    f.name ilike ${starts} escape '\\' or f.name ilike ${word} escape '\\'
    or fp.name ilike ${starts} escape '\\' or fp.name ilike ${word} escape '\\'
    or fg.name ilike ${starts} escape '\\' or fg.name ilike ${word} escape '\\'
  )`;
}

function folderContainsSql(pattern: string): SQL {
  return sql`(
    f.name ilike ${pattern} escape '\\'
    or fp.name ilike ${pattern} escape '\\'
    or fg.name ilike ${pattern} escape '\\'
  )`;
}

/**
 * BM25 over the indexed title and plain text. The FROM clause stays `docs`
 * so a folder join cannot make `pdb.score` throw and look like a missing index.
 * No title-prefix and no body ILIKE here.
 */
export function docBm25Sql(userId: string, query: string): SQL {
  const text = normalizeQuery(query);
  return sql`
    select d.id::text as id, d.title as title,
      coalesce(pdb.snippet(d.plain_text), left(coalesce(d.plain_text, ''), 400), '') as snippet,
      pdb.score(d.id) as score,
      d.updated_at as updated_at,
      coalesce((
        select nullif(concat_ws(' / ', fg.name, fp.name, f.name), '')
        from folders f
        left join folders fp on fp.id = f.parent_id
        left join folders fg on fg.id = fp.parent_id
        where f.id = d.folder_id
      ), '') as folder
    from docs d
    where d.kind = 'page'
      and (d.title ||| ${text} or d.plain_text ||| ${text})
      and ${docAccessSql(userId)}
    order by score desc, d.updated_at desc, d.id asc
    limit 30
  `;
}

/**
 * Deliberate title and folder prefix. Not a body scan, and not a fallback for an empty BM25 result.
 * "PRD 3" matches a title that starts with that string, including "PRD 32".
 */
export function docPrefixSql(userId: string, query: string): SQL {
  const text = normalizeQuery(query);
  const starts = likePrefix(text);
  const word = likeWordPrefix(text);
  return sql`
    ${docSelect(sql`left(coalesce(d.plain_text, ''), 400)`)}
    ${DOC_FROM}
    where d.kind = 'page'
      and ${docAccessSql(userId)}
      and (
        ${titlePrefixSql(sql`d.title`, starts, word)}
        or ${folderPrefixSql(starts, word)}
      )
    order by case when d.title ilike ${starts} escape '\\' then 0 else 1 end, length(d.title), d.updated_at desc, d.id asc
    limit 30
  `;
}

/** Used only when the BM25 statement fails because ParadeDB is unavailable. */
export function docBodySql(userId: string, query: string): SQL {
  const pattern = likeContains(normalizeQuery(query));
  return sql`
    ${docSelect(sql`left(coalesce(d.plain_text, ''), 400)`)}
    ${DOC_FROM}
    where d.kind = 'page'
      and ${docAccessSql(userId)}
      and (
        d.title ilike ${pattern} escape '\\'
        or d.plain_text ilike ${pattern} escape '\\'
        or ${folderContainsSql(pattern)}
      )
    order by case when d.title ilike ${likePrefix(normalizeQuery(query))} escape '\\' then 0 else 1 end, d.updated_at desc, d.id asc
    limit 30
  `;
}

const ISSUE_FROM = sql`from issues i
  left join teams t on t.id = i.team_id
  left join workflow_states ws on ws.id = i.workflow_state_id`;

function issueSelect(snippet: SQL): SQL {
  return sql`select i.id::text as id, i.title as title, i.number::text as number, i.team_number::text as team_number, t.key as team_key,
    coalesce(ws.name, i.state::text) as status, i.priority as priority, ${snippet} as snippet`;
}

function issueKeySql(query: string): SQL {
  const plan = keyPlan(query);
  const parts: SQL[] = [];
  if (plan.keyPrefix) {
    parts.push(sql`upper(coalesce(t.key, 'CLN') || '-' || coalesce(i.team_number, i.number)::text) like ${plan.keyPrefix} escape '\\'`);
    parts.push(sql`upper(coalesce(t.key, 'CLN') || '-' || i.number::text) like ${plan.keyPrefix} escape '\\'`);
  }
  if (plan.bareNumber != null) {
    parts.push(sql`i.number = ${plan.bareNumber} or i.team_number = ${plan.bareNumber}`);
  }
  if (plan.exact) {
    parts.push(sql`(
      upper(coalesce(t.key, '')) = ${plan.exact.teamKey}
      and (i.team_number = ${plan.exact.number} or i.number = ${plan.exact.number})
    )`);
    if (plan.exact.teamKey === "CLN") parts.push(sql`i.number = ${plan.exact.number}`);
  }
  if (parts.length === 0) return sql`false`;
  return sql.join(parts, sql` or `);
}

function issueLexicalOrder(query: string): SQL {
  const plan = keyPlan(query);
  const starts = likePrefix(normalizeQuery(query));
  const useExact = plan.exact ? 1 : 0;
  const useBare = plan.bareNumber != null ? 1 : 0;
  const usePrefix = plan.keyPrefix ? 1 : 0;
  const teamKey = plan.exact?.teamKey ?? "";
  const number = plan.exact?.number ?? 0;
  const bare = plan.bareNumber ?? 0;
  const keyPrefix = plan.keyPrefix ?? "";
  return sql`order by case
    when ${useExact} = 1 and (
      (upper(coalesce(t.key, '')) = ${teamKey} and (i.team_number = ${number} or i.number = ${number}))
      or (${teamKey} = 'CLN' and i.number = ${number})
    ) then 0
    when ${useBare} = 1 and (i.number = ${bare} or i.team_number = ${bare}) then 0
    when ${usePrefix} = 1 and (
      upper(coalesce(t.key, 'CLN') || '-' || coalesce(i.team_number, i.number)::text) like ${keyPrefix} escape '\\'
      or upper(coalesce(t.key, 'CLN') || '-' || i.number::text) like ${keyPrefix} escape '\\'
    ) then 1
    when i.title ilike ${starts} escape '\\' then 2
    else 3
  end, i.updated_at desc, i.number desc`;
}

/** BM25 over title, description, and indexed comments. Key lookup is not in this statement. */
export function issueBm25Sql(userId: string, query: string): SQL {
  const text = normalizeQuery(query);
  return sql`
    ${issueSelect(sql`coalesce(pdb.snippet(i.description), pdb.snippet(i.comment_text), pdb.snippet(i.title), left(coalesce(nullif(i.description, ''), i.comment_text, ''), 400), '')`)}
    , pdb.score(i.id) as score
    ${ISSUE_FROM}
    where ${issueVisibilitySql(userId)}
      and (i.title ||| ${text} or i.description ||| ${text} or i.comment_text ||| ${text})
    order by score desc, i.number desc
    limit 30
  `;
}

/** Title prefix plus issue key. Description and comments stay on BM25. */
export function issueLexicalSql(userId: string, query: string): SQL {
  const text = normalizeQuery(query);
  const starts = likePrefix(text);
  const word = likeWordPrefix(text);
  return sql`
    ${issueSelect(sql`left(coalesce(nullif(i.description, ''), i.comment_text, ''), 400)`)}
    ${ISSUE_FROM}
    where ${issueVisibilitySql(userId)}
      and (
        ${titlePrefixSql(sql`i.title`, starts, word)}
        or ${issueKeySql(query)}
      )
    ${issueLexicalOrder(query)}
    limit 40
  `;
}

/** Used only when the BM25 statement fails because ParadeDB is unavailable. */
export function issueBodySql(userId: string, query: string): SQL {
  const pattern = likeContains(normalizeQuery(query));
  return sql`
    ${issueSelect(sql`left(coalesce(nullif(i.description, ''), i.comment_text, ''), 400)`)}
    ${ISSUE_FROM}
    where ${issueVisibilitySql(userId)}
      and (
        i.title ilike ${pattern} escape '\\'
        or i.description ilike ${pattern} escape '\\'
        or i.comment_text ilike ${pattern} escape '\\'
        or ${issueKeySql(query)}
      )
    ${issueLexicalOrder(query)}
    limit 40
  `;
}

export function sqlText(query: SQL): string {
  return flattenChunk(query);
}

function flattenChunk(chunk: unknown): string {
  if (typeof chunk === "string") return chunk;
  if (typeof chunk === "number" || typeof chunk === "boolean") return String(chunk);
  if (!chunk || typeof chunk !== "object") return "";
  if ("queryChunks" in chunk && Array.isArray((chunk as { queryChunks: unknown[] }).queryChunks)) {
    return (chunk as { queryChunks: unknown[] }).queryChunks.map((part) => flattenChunk(part)).join("");
  }
  if ("value" in chunk) {
    const value = (chunk as { value: unknown }).value;
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) return value.map((part) => (typeof part === "string" ? part : "")).join("");
  }
  return "";
}
