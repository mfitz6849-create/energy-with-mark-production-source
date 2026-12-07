import {resolveCalendarSettings} from "../../../calendar-env.mjs";
import { requireOwner, type Env } from "../../../_auth";
import {
  constantTimeEqual, cookieValue, encryptRefreshToken,
  GOOGLE_CALENDAR_SCOPES, saveCalendarConnection,
} from "./_oauth.js";

const HOST = "energywithmark.com.au";
const COOKIE = "ewm_google_calendar_state";
const COOKIE_PATH = "/api/crm/calendar/callback";
const clearCookie = `${COOKIE}=; Path=${COOKIE_PATH}; Max-Age=0; Secure; HttpOnly; SameSite=Lax`;

function resultPage(origin: string, result: string) {
  return new Response(null, {
    status: 303,
    headers: {
      location: `${origin}/crm/calendar-setup/?calendar=${encodeURIComponent(result)}`,
      "set-cookie": clearCookie,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (url.hostname.toLowerCase() !== HOST) return new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
  if (!(await requireOwner(request, env))) return new Response("Owner access required.", { status: 401, headers: { "cache-control": "no-store" } });

  const state = url.searchParams.get("state") ?? "";
  const cookieState = cookieValue(request, COOKIE);
  const headers = new Headers({ "set-cookie": clearCookie, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  if (!state || !cookieState || !constantTimeEqual(state, cookieState)) {
    return new Response("The Google Calendar connection expired or could not be verified. Return to the CRM and try again.", { status: 400, headers });
  }
  if (url.searchParams.has("error")) return resultPage(url.origin, "authorization_denied");

  const code = url.searchParams.get("code") ?? "";
  const {settings, configured}=resolveCalendarSettings(env);
  const allowedEmail = settings.allowed_email.toLowerCase();
  if (!code || code.length > 2048 || !configured) return resultPage(url.origin, "not_configured");

  try {
    const form = new URLSearchParams({
      client_id: settings.client_id,
      client_secret: settings.client_secret,
      code,
      redirect_uri: "https://energywithmark.com.au/api/crm/calendar/callback",
      grant_type: "authorization_code",
    });
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: form.toString(),
    });
    const token = await tokenResponse.json().catch(() => null);
    if (!tokenResponse.ok || !token?.access_token || !token?.refresh_token) return resultPage(url.origin, "token_exchange_failed");
    const granted = new Set(String(token.scope ?? "").split(/\s+/).filter(Boolean));
    if (GOOGLE_CALENDAR_SCOPES.some(scope => scope.startsWith("https://") && !granted.has(scope))) {
      return resultPage(url.origin, "required_scope_missing");
    }

    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${token.access_token}`, accept: "application/json" },
    });
    const profile = await profileResponse.json().catch(() => null);
    const email = String(profile?.email ?? "").trim().toLowerCase();
    if (!profileResponse.ok || profile?.email_verified !== true || !email || email !== allowedEmail) {
      return resultPage(url.origin, "calendar_account_mismatch");
    }

    const protectedToken = await encryptRefreshToken(token.refresh_token, settings.token_key);
    await saveCalendarConnection(env.DB, {
      email,
      ciphertext: protectedToken.ciphertext,
      iv: protectedToken.iv,
      scopes: [...granted].filter(scope => GOOGLE_CALENDAR_SCOPES.includes(scope)).join(" "),
      connectedAt: new Date().toISOString(),
    });
    return resultPage(url.origin, "connected");
  } catch {
    return resultPage(url.origin, "connection_failed");
  }
};
