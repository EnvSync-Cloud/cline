# GitHub

## Purpose

One GitHub App for the workspace. Issue comments that start with `/` are commands handled inside the existing webhook. There is no second bot.

## Owns

- `packages/integrations/src/github-app.ts` — App manifest, stored on the workspace `github` integration
- `packages/integrations/src/github.ts` — `syncGitHubEvent`
- `apps/web/src/app/api/webhooks/github/route.ts` — inbound webhook; calls `syncGitHubEvent`
- `packages/integrations/src/github-commands.ts` — `parseGithubCommand`
- `packages/integrations/src/github-command-run.ts` — command side effects
- `packages/integrations/src/github-ask.ts` — read-only `/ask` reply
- `packages/integrations/src/github-api.ts` — comment post; prefixes the body with the command marker
- `packages/config/src/constants.ts` — `GITHUB_COMMAND_MARKER` (`<!-- cline-command -->`)
- `apps/web/src/components/automations/automation-toggles.tsx` — the `/ask` switch, on the All tab
- `packages/db/src/schema/settings.ts` — `githubAskEnabled`, `githubAskUserId`
- `packages/db/src/sql/0031_agent_threads.ts` — columns `github_ask_enabled` (default false) and `github_ask_user_id`

## Contracts

- Commands recognized by `parseGithubCommand`: `/link`, `/unlink`, `/status`, `/docs`, `/help`, `/release <version>`, `/relate <ref> <blocks|related|blocked-by|duplicate>`, `/ask`. Anything else gets the help text.
- A body that already contains `<!-- cline-command -->` or the `<!-- cline-link:` prefix is not parsed again.
- Database side effects of a command run even when the GitHub comment post is skipped.
- A failed comment post is audited as `github.comment_failed`.
- `/ask` does nothing useful until an admin enables it. The switch lives on Automations → All (`label` "GitHub /ask"). The reply uses that admin's saved agent provider, is read-only (no propose tools), and is capped. Flag off, empty prompt, or no provider produces a static comment.
- `blocked-by` on `/relate` stores the relation in the other direction (`blocks` from the named issue).

## Change recipes

Add a slash command:

1. Recognize the first line in `parseGithubCommand` in `packages/integrations/src/github-commands.ts`.
2. Perform the write in `packages/integrations/src/github-command-run.ts`.
3. Post the reply through the existing comment helper so the body starts with `GITHUB_COMMAND_MARKER`.
4. Extend the help line in `packages/integrations/src/github-commands.ts`.
5. Add a case in `packages/integrations/src/github-commands.test.ts`.

Turn on `/ask` for a workspace: an admin uses the switch in `apps/web/src/components/automations/automation-toggles.tsx`. That sets `github_ask_enabled` and stores their user id. Do not default the column to true.

## Verify

`pnpm test:unit` includes `packages/integrations/src/github-commands.test.ts` and `packages/integrations/src/github-ask.test.ts`.

## Do not

- Add a second GitHub App, a second webhook route, or a second comment parser.
- Re-parse a comment that starts with the command marker.
- Let `/ask` call propose tools, or complete, cancel, or reassign an issue.
- Enable `/ask` by changing the column default.
