/** Public OAuth clients for Client ID Metadata Documents. Existing rows stay confidential. */
export const migration0023 = `
ALTER TABLE oauth_apps ADD COLUMN IF NOT EXISTS token_endpoint_auth_method text NOT NULL DEFAULT 'client_secret_post';
ALTER TABLE oauth_apps ALTER COLUMN client_secret_hash DROP NOT NULL;
ALTER TABLE oauth_apps DROP CONSTRAINT IF EXISTS oauth_apps_auth_method_secret_check;
ALTER TABLE oauth_apps ADD CONSTRAINT oauth_apps_auth_method_secret_check CHECK (
  token_endpoint_auth_method IN ('none', 'client_secret_post', 'client_secret_basic')
  AND (
    (token_endpoint_auth_method = 'none' AND client_secret_hash IS NULL)
    OR (token_endpoint_auth_method <> 'none' AND client_secret_hash IS NOT NULL)
  )
);
`;
