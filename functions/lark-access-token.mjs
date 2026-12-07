const DEFAULT_APP_ID = "cli_aa51193ab178de2b";
const TOKEN_ENDPOINT = "https://open.larksuite.com/open-apis/authen/v2/oauth/token";
const LOCK_PREFIX = "refresh_in_progress:";
const LOCK_STALE_MINUTES = 2;
const LOCK_WAIT_MS = 150;
const LOCK_WAIT_ATTEMPTS = 20;

function encode64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function decode64(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function encryptionKey(secret) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ewm-lark-user-token-v1:${secret}`));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function decrypt(value, iv, key) {
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode64(iv) }, key, decode64(value));
  return new TextDecoder().decode(clear);
}

async function encrypt(value, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return { ciphertext: encode64(new Uint8Array(ciphertext)), iv: encode64(iv) };
}

function safeProviderCode(value) {
  const safe = String(value ?? "unknown").replace(/[^a-z0-9_-]/gi, "_").toLowerCase().slice(0, 32);
  return safe || "unknown";
}

export function parseLarkTokenResponse(status, body) {
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error(`refresh_http_${status}_non_json`);
  }
  const providerCode = safeProviderCode(payload?.code ?? payload?.error ?? "unknown");
  if (Number(status) < 200 || Number(status) >= 300 || payload?.error ||
      (payload?.code !== undefined && Number(payload.code) !== 0)) {
    throw new Error(`refresh_http_${status}_${providerCode}`);
  }
  const token = payload?.data ?? payload;
  if (!token?.access_token || !Number.isFinite(Number(token.expires_in)) || Number(token.expires_in) <= 0) {
    throw new Error("refresh_invalid_response");
  }
  return token;
}

export function requiresLarkReauthorization(code) {
  return code === "refresh_expired" ||
    code === "reauthorization_required" ||
    /^refresh_http_\d{3}_20064$/.test(code) ||
    /^oauth_20064$/.test(code);
}

function requiredScopesPresent(scopes, requiredScopes) {
  const granted = new Set(String(scopes ?? "").split(/\s+/).filter(Boolean));
  return requiredScopes.every(scope => granted.has(scope));
}

function readConnection(db) {
  return db.prepare(`SELECT status, access_token_ciphertext, access_token_iv,
      refresh_token_ciphertext, refresh_token_iv, access_token_expires_at,
      refresh_token_expires_at, granted_scopes, last_error_code, updated_at
    FROM lark_mail_connection WHERE id=1 LIMIT 1`).first();
}

async function saveError(db, code, lockId, reauthorize) {
  try {
    if (lockId) {
      await db.prepare(`UPDATE lark_mail_connection SET status=?, last_error_code=?,
        updated_at=CURRENT_TIMESTAMP WHERE id=1 AND last_error_code=?`)
        .bind(reauthorize ? "reauthorization_required" : "connected", code, lockId).run();
    } else {
      await db.prepare(`UPDATE lark_mail_connection SET status=?, last_error_code=?,
        updated_at=CURRENT_TIMESTAMP WHERE id=1 AND status='connected'`)
        .bind(reauthorize ? "reauthorization_required" : "connected", code).run();
    }
  } catch {
    // Preserve the original, redacted provider failure if status recording fails.
  }
}

function safeRefreshFailure(error) {
  const message = error instanceof Error ? error.message : "";
  if (/^(?:refresh_http_\d{3}_[a-z0-9_-]{1,32}|refresh_invalid_response|refresh_expired|reauthorization_required|lark_scope_missing|token_persist_failed|token_decryption_failed|refresh_in_progress)$/i.test(message)) {
    return message.toLowerCase();
  }
  return "refresh_network_error";
}

async function connectionAccessToken(row, key) {
  return decrypt(row.access_token_ciphertext, row.access_token_iv, key);
}

async function resolveAccessToken(db, secret, appId, requiredScopes, fetchImpl, retry) {
  if (!secret) throw new Error("app_secret_missing");
  const row = await readConnection(db);
  if (!row) throw new Error("mailbox_not_connected");
  if (row.status === "reauthorization_required") {
    throw new Error(requiresLarkReauthorization(row.last_error_code) ? row.last_error_code : "reauthorization_required");
  }
  if (row.status !== "connected") throw new Error("mailbox_not_connected");

  const key = await encryptionKey(secret);
  const now = Date.now();
  const accessExpiry = Date.parse(row.access_token_expires_at ?? "");
  if (Number.isFinite(accessExpiry) && accessExpiry > now + 60_000) {
    if (!requiredScopesPresent(row.granted_scopes, requiredScopes)) throw new Error("lark_scope_missing");
    return connectionAccessToken(row, key);
  }

  const refreshExpiry = Date.parse(row.refresh_token_expires_at ?? "");
  if (Number.isFinite(refreshExpiry) && refreshExpiry <= now) {
    await saveError(db, "refresh_expired", null, true);
    throw new Error("refresh_expired");
  }

  const lockId = `${LOCK_PREFIX}${crypto.randomUUID()}`;
  const claimed = await db.prepare(`UPDATE lark_mail_connection
    SET last_error_code=?, updated_at=CURRENT_TIMESTAMP
    WHERE id=1 AND status='connected' AND access_token_expires_at=?
      AND (COALESCE(last_error_code,'') NOT LIKE 'refresh_in_progress:%'
        OR datetime(updated_at) < datetime('now','-${LOCK_STALE_MINUTES} minutes'))`)
    .bind(lockId, row.access_token_expires_at).run();

  if (Number(claimed?.meta?.changes ?? 0) !== 1) {
    if (retry > 0) throw new Error("refresh_in_progress");
    for (let attempt = 0; attempt < LOCK_WAIT_ATTEMPTS; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, LOCK_WAIT_MS));
      const current = await readConnection(db);
      if (!current) throw new Error("mailbox_not_connected");
      if (current.status === "reauthorization_required") {
        throw new Error(requiresLarkReauthorization(current.last_error_code) ? current.last_error_code : "reauthorization_required");
      }
      if (current.status === "connected" && Date.parse(current.access_token_expires_at ?? "") > Date.now() + 60_000) {
        if (!requiredScopesPresent(current.granted_scopes, requiredScopes)) throw new Error("lark_scope_missing");
        return connectionAccessToken(current, key);
      }
      if (current.status !== "connected") throw new Error("mailbox_not_connected");
      if (!String(current.last_error_code ?? "").startsWith(LOCK_PREFIX)) {
        return resolveAccessToken(db, secret, appId, requiredScopes, fetchImpl, retry + 1);
      }
    }
    throw new Error("refresh_in_progress");
  }

  try {
    let refreshToken;
    try {
      refreshToken = await decrypt(row.refresh_token_ciphertext, row.refresh_token_iv, key);
    } catch {
      throw new Error("token_decryption_failed");
    }
    const response = await fetchImpl(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        grant_type: "refresh_token",
        client_id: appId || DEFAULT_APP_ID,
        client_secret: secret,
        refresh_token: refreshToken,
      }),
    });
    const token = parseLarkTokenResponse(response.status, await response.text());
    const nextRefresh = token.refresh_token || refreshToken;
    const [access, refresh] = await Promise.all([encrypt(token.access_token, key), encrypt(nextRefresh, key)]);
    const updatedAt = Date.now();
    const accessExpires = new Date(updatedAt + Number(token.expires_in) * 1000).toISOString();
    const refreshExpires = token.refresh_expires_in
      ? new Date(updatedAt + Number(token.refresh_expires_in) * 1000).toISOString()
      : row.refresh_token_expires_at;
    const scopes = token.scope || row.granted_scopes;
    const saved = await db.prepare(`UPDATE lark_mail_connection SET status='connected',
      access_token_ciphertext=?, access_token_iv=?, refresh_token_ciphertext=?, refresh_token_iv=?,
      access_token_expires_at=?, refresh_token_expires_at=?, granted_scopes=?,
      last_error_code=NULL, updated_at=CURRENT_TIMESTAMP
      WHERE id=1 AND status='connected' AND last_error_code=?`)
      .bind(access.ciphertext, access.iv, refresh.ciphertext, refresh.iv, accessExpires, refreshExpires, scopes, lockId).run();
    if (Number(saved?.meta?.changes ?? 0) !== 1) {
      const latest = await readConnection(db);
      if (latest?.status === "connected" && Date.parse(latest.access_token_expires_at ?? "") > Date.now() + 60_000) {
        if (!requiredScopesPresent(latest.granted_scopes, requiredScopes)) throw new Error("lark_scope_missing");
        return connectionAccessToken(latest, key);
      }
      throw new Error("refresh_in_progress");
    }
    if (!requiredScopesPresent(scopes, requiredScopes)) {
      await saveError(db, "lark_scope_missing", null, false);
      throw new Error("lark_scope_missing");
    }
    return token.access_token;
  } catch (error) {
    const code = safeRefreshFailure(error);
    await saveError(db, code, lockId, requiresLarkReauthorization(code));
    throw new Error(code);
  }
}

export async function getLarkAccessToken(db, secret, appId = DEFAULT_APP_ID, options = {}) {
  const requiredScopes = Array.isArray(options.requiredScopes) ? options.requiredScopes : [];
  const fetchImpl = options.fetchImpl || fetch;
  return resolveAccessToken(db, secret, appId, requiredScopes, fetchImpl, 0);
}
