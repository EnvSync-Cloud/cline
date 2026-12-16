import { approveOAuthAction, denyOAuthAction } from "@/lib/actions/oauth";
import { getSession } from "@/lib/auth";
import { ensureCimdClient } from "@/lib/cimd";
import { OAuthFlowError, oauthErrorRedirect, previewAuthorizationRequest } from "@cline/db";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const SCOPE_COPY: Record<string, string> = {
  read: "Read issues, projects, documents, and the rest of the workspace",
  write: "Update workspace data",
  "issues:create": "Create issues",
  "comments:create": "Post comments",
  admin: "Administer the workspace",
};

function one(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const input = {
    clientId: one(query.client_id),
    redirectUri: one(query.redirect_uri),
    scope: one(query.scope),
    state: one(query.state),
    codeChallenge: one(query.code_challenge),
    codeChallengeMethod: one(query.code_challenge_method),
    responseType: one(query.response_type),
  };
  const notice = one(query.oauth_error);
  const session = await getSession();
  if (!session) redirect("/login");

  let blocked: string | null = null;
  let preview: Awaited<ReturnType<typeof previewAuthorizationRequest>> | null = null;
  try {
    await ensureCimdClient(input.clientId, session.user.id);
    preview = await previewAuthorizationRequest(input);
  } catch (error) {
    if (error instanceof OAuthFlowError && error.redirectable) redirect(oauthErrorRedirect(input.redirectUri, error.oauthError, input.state, error.message));
    blocked = error instanceof Error ? error.message : "This authorization request is invalid.";
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12 text-[13px]">
      <h1 className="text-[15px] font-medium text-foreground">Authorize application</h1>
      {blocked || !preview ? (
        <p className="mt-4 text-red-300">{blocked ?? "This authorization request is invalid."}</p>
      ) : (
        <>
          <p className="mt-2 text-muted-foreground">
            <span className="text-foreground">{preview.app.name}</span>
            {preview.app.developer ? ` by ${preview.app.developer}` : ""} wants access to your Cline workspace.
          </p>
          <p className="mt-1 break-all text-[12px] text-muted-foreground">{preview.app.clientId}</p>
          {preview.app.tokenEndpointAuthMethod === "none" ? (
            <p className="mt-2 text-[12px] text-muted-foreground">This client is identified by its URL. Cline loaded the name and redirect URIs from that client metadata document.</p>
          ) : null}
          {preview.app.tokenEndpointAuthMethod === "none" && preview.app.developerUrl ? (
            <p className="mt-1 break-all text-[12px] text-muted-foreground">{preview.app.developerUrl}</p>
          ) : null}
          {notice ? <p className="mt-3 text-red-300">{notice}</p> : null}
          <form action={approveOAuthAction} className="mt-6 flex flex-col gap-3">
            {Object.entries(input).map(([key, value]) => (
              <input key={key} type="hidden" name={key === "clientId" ? "client_id" : key === "redirectUri" ? "redirect_uri" : key === "codeChallenge" ? "code_challenge" : key === "codeChallengeMethod" ? "code_challenge_method" : key === "responseType" ? "response_type" : key} value={value} />
            ))}
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[12px] text-muted-foreground">Scopes</legend>
              {preview.scopes.map((scope) => (
                <label key={scope} className="flex items-start gap-2">
                  <input type="checkbox" name="scope_choice" value={scope} defaultChecked className="mt-0.5" />
                  <span>
                    <span className="font-medium">{scope}</span>
                    <span className="block text-[12px] text-muted-foreground">{SCOPE_COPY[scope] ?? scope}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="mt-2 flex gap-2">
              <button type="submit" className="h-8 rounded-md bg-[#5e6ad2] px-3 text-[13px] text-white">
                Authorize
              </button>
            </div>
          </form>
          <form action={denyOAuthAction}>
            {Object.entries(input).map(([key, value]) => (
              <input key={key} type="hidden" name={key === "clientId" ? "client_id" : key === "redirectUri" ? "redirect_uri" : key === "codeChallenge" ? "code_challenge" : key === "codeChallengeMethod" ? "code_challenge_method" : key === "responseType" ? "response_type" : key} value={value} />
            ))}
            <button type="submit" className="h-8 rounded-md px-3 text-[13px] text-muted-foreground hover:bg-white/[0.04]">
              Deny
            </button>
          </form>
        </>
      )}
    </main>
  );
}
