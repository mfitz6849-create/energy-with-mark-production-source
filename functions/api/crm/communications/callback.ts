import { requireOwner, type Env } from "../../../_auth";
import { verifyLarkMailboxIdentity } from "../../../lark-mailbox-identity.mjs";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const APP_ID = "cli_aa51193ab178de2b";
const REDIRECT_URI = "https://energywithmark.com.au/api/crm/communications/callback";
const clearState = "ewm_lark_oauth_state=; Path=/api/crm/communications/callback; Max-Age=0; Secure; HttpOnly; SameSite=Lax";
const resultPage = (origin: string, result: string) => new Response(null, {
  status: 303,
  headers: { "location": `${origin}/crm/communications/?connection=${encodeURIComponent(result)}`, "set-cookie": clearState, "cache-control": "no-store", "referrer-policy": "no-referrer" },
});

function equal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function cookieValue(request: Request, name: string): string {
  const value = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(`${name}=`));
  return value ? value.slice(name.length + 1) : "";
}

function b64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function encryptionKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ewm-lark-user-token-v1:${secret}`));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
}

async function protect(value: string, key: CryptoKey): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return { ciphertext: b64(new Uint8Array(encrypted)), iv: b64(iv) };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!HOSTS.has(url.hostname.toLowerCase()) || !(await requireOwner(request, env))) return new Response("Owner access required.", { status: 401, headers: { "cache-control": "no-store" } });
  const state = url.searchParams.get("state") ?? "";
  const cookieState = cookieValue(request, "ewm_lark_oauth_state");
  const headers = new Headers({ "set-cookie": clearState, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  if (!state || !cookieState || !equal(state, cookieState)) return new Response("The Lark connection expired or could not be verified. Return to Communications and try again.", { status: 400, headers });
  if (url.searchParams.has("error")) return resultPage(url.origin, "authorization_denied");

  const code = url.searchParams.get("code") ?? "";
  if (!code || code.length > 2048 || !env.LARK_APP_SECRET) return resultPage(url.origin, "connection_failed");
  try {
    const response = await fetch("https://open.larksuite.com/open-apis/authen/v2/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ grant_type: "authorization_code", client_id: APP_ID, client_secret: env.LARK_APP_SECRET, code, redirect_uri: REDIRECT_URI }),
    });
    const payload = await response.json() as {
      code?: number | string; msg?: string; error?: string;
      data?: { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; scope?: string };
      access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; scope?: string;
    };
    if (!response.ok || payload.error || (payload.code !== undefined && Number(payload.code) !== 0)) {
      const safeCode = payload.code !== undefined ? String(payload.code) : payload.error ? payload.error.replace(/[^a-z0-9_-]/gi, "_").slice(0, 40) : String(response.status);
      throw new Error(`oauth_${safeCode || response.status}`);
    }
    const token = payload.data ?? payload;
    if (!token.access_token) throw new Error("oauth_missing_access_token");
    if (!token.refresh_token) throw new Error("oauth_missing_refresh_token");
    if (!Number.isFinite(token.expires_in) || !token.expires_in || token.expires_in <= 0) throw new Error("oauth_missing_expiry");

    await verifyLarkMailboxIdentity(token.access_token);

    const folderResponse = await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/folders?page_size=1", {
      headers: { authorization: `Bearer ${token.access_token}`, accept: "application/json" },
    });
    const folders = await folderResponse.json() as { code?: number };
    if (!folderResponse.ok || folders.code !== 0) throw new Error(`mail_scope_${folders.code ?? folderResponse.status}`);

    const key = await encryptionKey(env.LARK_APP_SECRET);
    const [access, refresh] = await Promise.all([protect(token.access_token, key), protect(token.refresh_token, key)]);
    const now = new Date();
    const accessExpires = new Date(now.getTime() + token.expires_in * 1000).toISOString();
    const refreshExpires = token.refresh_expires_in ? new Date(now.getTime() + token.refresh_expires_in * 1000).toISOString() : null;
    await env.DB.prepare(`
      INSERT INTO lark_mail_connection (id, mailbox_id, status, access_token_ciphertext, access_token_iv,
        refresh_token_ciphertext, refresh_token_iv, access_token_expires_at, refresh_token_expires_at,
        granted_scopes, connected_at, updated_at)
      VALUES (1, 'me', 'connected', ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET mailbox_id='me', status='connected', access_token_ciphertext=excluded.access_token_ciphertext,
        access_token_iv=excluded.access_token_iv, refresh_token_ciphertext=excluded.refresh_token_ciphertext,
        refresh_token_iv=excluded.refresh_token_iv, access_token_expires_at=excluded.access_token_expires_at,
        refresh_token_expires_at=excluded.refresh_token_expires_at, granted_scopes=excluded.granted_scopes,
        connected_at=excluded.connected_at, last_error_code=NULL, updated_at=CURRENT_TIMESTAMP
    `).bind(access.ciphertext, access.iv, refresh.ciphertext, refresh.iv, accessExpires, refreshExpires, token.scope ?? "", now.toISOString()).run();

    return new Response(null, { status: 303, headers: { ...Object.fromEntries(headers.entries()), location: `${url.origin}/crm/communications/?connection=connected` } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    const profileFailure = /^lark_mailbox_profile_(?:missing_token|network_error|body_read_http_\d{3}|non_json_http_\d{3}|http_\d{3}(?:_\d{1,10})?|email_missing)$/.test(message);
    const code = message === "lark_mailbox_identity_mismatch" ? message
      : profileFailure ? message
      : /^[a-z_]+_[0-9]+$/.test(message) ? message
      : "connection_error";
    if (message === "lark_mailbox_identity_mismatch") return resultPage(url.origin, "mailbox_identity_mismatch");
    console.error("Lark OAuth callback failed", code);
    try {
      await env.DB.prepare("INSERT INTO lark_mail_connection (id, mailbox_id, status, access_token_ciphertext, access_token_iv, refresh_token_ciphertext, refresh_token_iv, access_token_expires_at, granted_scopes, connected_at, last_error_code, updated_at) VALUES (1,'me','error','','','','','1970-01-01T00:00:00.000Z','',CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET status='error',last_error_code=excluded.last_error_code,updated_at=CURRENT_TIMESTAMP").bind(code).run();
    } catch { /* migration may not yet be applied */ }
    return resultPage(url.origin, profileFailure ? "lark_mailbox_profile_check_failed" : "connection_failed");
  }
};

