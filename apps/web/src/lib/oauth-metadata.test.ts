import assert from "node:assert/strict";
import test from "node:test";
import { authorizationServerMetadata } from "./oauth-metadata";

test("CIMD metadata is absent until FEATURE_CIMD is on", () => {
  const previous = process.env.FEATURE_CIMD;
  delete process.env.FEATURE_CIMD;
  try {
    const off = authorizationServerMetadata();
    assert.equal(off.client_id_metadata_document_supported, undefined);
    assert.deepEqual(off.token_endpoint_auth_methods_supported, ["client_secret_basic", "client_secret_post"]);
    process.env.FEATURE_CIMD = "1";
    const on = authorizationServerMetadata();
    assert.equal(on.client_id_metadata_document_supported, true);
    assert.deepEqual(on.token_endpoint_auth_methods_supported, ["client_secret_basic", "client_secret_post", "none"]);
    assert.deepEqual(on.revocation_endpoint_auth_methods_supported, ["client_secret_basic", "client_secret_post"]);
    assert.deepEqual(on.introspection_endpoint_auth_methods_supported, ["client_secret_basic", "client_secret_post"]);
  } finally {
    if (previous === undefined) delete process.env.FEATURE_CIMD;
    else process.env.FEATURE_CIMD = previous;
  }
});
