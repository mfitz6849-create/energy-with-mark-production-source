import test from "node:test";
import assert from "node:assert/strict";
import { getLarkAccessToken, parseLarkTokenResponse } from "../../functions/lark-access-token.mjs";

const SECRET = "unit-test-only-secret";
const SCOPES = "mail:user_mailbox.message:readonly mail:user_mailbox.message:send";

function encode64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function encrypted(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ewm-lark-user-token-v1:${SECRET}`));
  const key = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return { ciphertext: encode64(new Uint8Array(ciphertext)), iv: encode64(iv) };
}

async function fixture() {
  const access = await encrypted("expired-access");
  const refresh = await encrypted("old-refresh");
  const now = Date.now();
  return new FakeD1({
    status: "connected",
    access_token_ciphertext: access.ciphertext,
    access_token_iv: access.iv,
    refresh_token_ciphertext: refresh.ciphertext,
    refresh_token_iv: refresh.iv,
    access_token_expires_at: new Date(now - 86_400_000).toISOString(),
    refresh_token_expires_at: new Date(now + 86_400_000).toISOString(),
    granted_scopes: SCOPES,
    last_error_code: null,
    updated_at: new Date().toISOString(),
  });
}

class FakeD1 {
  constructor(row) { this.row = row; }
  prepare(sql) {
    const db = this;
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async first() { return { ...db.row }; },
      async run() {
        if (sql.includes("NOT LIKE 'refresh_in_progress:%'")) {
          const locked = String(db.row.last_error_code ?? "").startsWith("refresh_in_progress:");
          const stale = Date.parse(db.row.updated_at ?? "") < Date.now() - 120_000;
          if (db.row.status !== "connected" || db.row.access_token_expires_at !== values[1] || (locked && !stale)) {
            return { meta: { changes: 0 } };
          }
          db.row.last_error_code = values[0];
          db.row.updated_at = new Date().toISOString();
          return { meta: { changes: 1 } };
        }
        if (sql.includes("SET status='connected'")) {
          if (db.row.last_error_code !== values[7]) return { meta: { changes: 0 } };
          [db.row.access_token_ciphertext, db.row.access_token_iv,
            db.row.refresh_token_ciphertext, db.row.refresh_token_iv,
            db.row.access_token_expires_at, db.row.refresh_token_expires_at,
            db.row.granted_scopes] = values.slice(0, 7);
          db.row.status = "connected";
          db.row.last_error_code = null;
          db.row.updated_at = new Date().toISOString();
          return { meta: { changes: 1 } };
        }
        if (sql.includes("SET status=?, last_error_code=?")) {
          if (db.row.last_error_code !== values[2]) return { meta: { changes: 0 } };
          db.row.status = values[0];
          db.row.last_error_code = values[1];
          db.row.updated_at = new Date().toISOString();
          return { meta: { changes: 1 } };
        }
        if (sql.includes("SET status='reauthorization_required'")) {
          db.row.status = "reauthorization_required";
          db.row.last_error_code = values[0];
          return { meta: { changes: 1 } };
        }
        throw new Error("Unexpected D1 statement");
      },
    };
  }
}

test("Lark refresh parser preserves provider code without exposing response content", () => {
  assert.throws(
    () => parseLarkTokenResponse(400, JSON.stringify({ code: 20064, msg: "refresh token rejected" })),
    /refresh_http_400_20064/,
  );
  assert.throws(
    () => parseLarkTokenResponse(403, "<!DOCTYPE html><html>edge</html>"),
    /refresh_http_403_non_json/,
  );
});

test("a revoked refresh token is recorded as reauthorization required", async () => {
  const db = await fixture();
  await assert.rejects(
    getLarkAccessToken(db, SECRET, "test-app", {
      fetchImpl: async () => new Response(JSON.stringify({ code: 20064, msg: "refresh token rejected" }), { status: 400 }),
    }),
    /refresh_http_400_20064/,
  );
  assert.equal(db.row.status, "reauthorization_required");
  assert.equal(db.row.last_error_code, "refresh_http_400_20064");
});

test("concurrent callers share one refresh and receive the rotated token", async () => {
  const db = await fixture();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    await new Promise(resolve => setTimeout(resolve, 250));
    return new Response(JSON.stringify({ code: 0, data: {
      access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600,
      refresh_expires_in: 86400, scope: SCOPES,
    } }), { status: 200 });
  };
  const options = { fetchImpl, requiredScopes: ["mail:user_mailbox.message:readonly"] };
  const tokens = await Promise.all([
    getLarkAccessToken(db, SECRET, "test-app", options),
    getLarkAccessToken(db, SECRET, "test-app", options),
  ]);
  assert.deepEqual(tokens, ["new-access", "new-access"]);
  assert.equal(calls, 1);
  assert.equal(db.row.last_error_code, null);
});
