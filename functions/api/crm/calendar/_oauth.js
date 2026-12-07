import {resolveCalendarSettings} from "../../../calendar-env.mjs";
export const GOOGLE_CALLBACK_URI = "https://energywithmark.com.au/api/crm/calendar/callback";
export const GOOGLE_CALENDAR_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events.freebusy",
  "https://www.googleapis.com/auth/calendar.events.owned",
];

export function cookieValue(request, name) {
  const prefix = name + "=";
  const part = (request.headers.get("cookie") || "").split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
  return part ? part.slice(prefix.length) : "";
}

export function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function createOAuthState() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64Url(bytes);
}

export function buildAuthorizationUrl(clientId, state) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", GOOGLE_CALLBACK_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_CALENDAR_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

function base64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64Url(bytes) {
  return base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function encryptionKey(secret) {
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("ewm-google-calendar-refresh-token-v1:" + secret),
  );
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptRefreshToken(token, secret) {
  if (!token || !secret) throw new Error("calendar_encryption_not_configured");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(secret);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(token),
  );
  return { ciphertext: base64(new Uint8Array(encrypted)), iv: base64(iv) };
}

export async function decryptRefreshToken(ciphertext, iv, secret) {
  if (!ciphertext || !iv || !secret) throw new Error("calendar_connection_unavailable");
  const key = await encryptionKey(secret);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decodeBase64(iv) }, key, decodeBase64(ciphertext));
  return new TextDecoder().decode(clear);
}

export async function ensureCalendarTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS google_calendar_connection (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    provider_email TEXT NOT NULL,
    refresh_token_ciphertext TEXT NOT NULL,
    refresh_token_iv TEXT NOT NULL,
    scopes TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('connected', 'reauthorization_required', 'error')),
    connected_at TEXT NOT NULL,
    last_error_code TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
}

export async function saveCalendarConnection(db, record) {
  await ensureCalendarTable(db);
  await db.prepare(`INSERT INTO google_calendar_connection
    (id, provider_email, refresh_token_ciphertext, refresh_token_iv, scopes, status, connected_at, last_error_code)
    VALUES (1, ?, ?, ?, ?, 'connected', ?, NULL)
    ON CONFLICT(id) DO UPDATE SET provider_email=excluded.provider_email,
      refresh_token_ciphertext=excluded.refresh_token_ciphertext, refresh_token_iv=excluded.refresh_token_iv,
      scopes=excluded.scopes, status='connected', connected_at=excluded.connected_at,
      last_error_code=NULL, updated_at=CURRENT_TIMESTAMP`)
    .bind(record.email, record.ciphertext, record.iv, record.scopes, record.connectedAt).run();
}

export async function getCalendarAccessToken(env, { requireWrite = false } = {}) {
  const {settings, configured}=resolveCalendarSettings(env);
  if (!configured) throw new Error("calendar_not_configured");
  const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='google_calendar_connection'").first();
  if (!table) throw new Error("calendar_not_connected");
  const row = await env.DB.prepare(`SELECT provider_email, refresh_token_ciphertext, refresh_token_iv, scopes, status
    FROM google_calendar_connection WHERE id=1 LIMIT 1`).first();
  if (!row || row.status !== "connected") throw new Error("calendar_not_connected");
  if (String(row.provider_email).toLowerCase() !== String(settings.allowed_email).trim().toLowerCase()) {
    throw new Error("calendar_owner_mismatch");
  }
  const scopes = String(row.scopes ?? "").split(/\s+/).filter(Boolean);
  if (!scopes.includes("https://www.googleapis.com/auth/calendar.events.freebusy")) throw new Error("calendar_read_scope_missing");
  if (requireWrite && !scopes.includes("https://www.googleapis.com/auth/calendar.events.owned")) throw new Error("calendar_write_scope_missing");
  const refreshToken = await decryptRefreshToken(row.refresh_token_ciphertext, row.refresh_token_iv, settings.token_key);
  const form = new URLSearchParams({
    client_id: settings.client_id,
    client_secret: settings.client_secret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form.toString(),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.access_token) {
    const code = payload?.error === "invalid_grant" ? "reauthorization_required" : "calendar_refresh_failed";
    if (code === "reauthorization_required") {
      await env.DB.prepare(`UPDATE google_calendar_connection SET status='reauthorization_required',
        last_error_code=?, updated_at=CURRENT_TIMESTAMP WHERE id=1`).bind(code).run();
    }
    throw new Error(code);
  }
  return { accessToken: payload.access_token, email: row.provider_email, scopes };
}

