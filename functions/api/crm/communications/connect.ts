import { requireOwner, type Env } from "../../../_auth";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const APP_ID = "cli_aa51193ab178de2b";
const REDIRECT_URI = "https://energywithmark.com.au/api/crm/communications/callback";
const SCOPES = [
  "offline_access",
  "mail:user_mailbox.event.mail_address:read",
  "mail:user_mailbox.folder:read",
  "mail:user_mailbox.message.address:read",
  "mail:user_mailbox.message.body:read",
  "mail:user_mailbox.message.subject:read",
  "mail:user_mailbox.message:modify",
  "mail:user_mailbox.message:readonly",
  "mail:user_mailbox.message:send",
  "mail:user_mailbox:readonly",
].join(" ");

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!HOSTS.has(url.hostname.toLowerCase()) || !(await requireOwner(request, env))) return new Response("Owner access required.", { status: 401, headers: { "cache-control": "no-store" } });
  if (!env.LARK_APP_SECRET) return Response.redirect(`${url.origin}/crm/communications/?connection=not_configured`, 303);

  const stateBytes = crypto.getRandomValues(new Uint8Array(32));
  const state = btoa(String.fromCharCode(...stateBytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const authorize = new URL("https://open.larksuite.com/open-apis/authen/v1/authorize");
  authorize.searchParams.set("app_id", APP_ID);
  authorize.searchParams.set("redirect_uri", REDIRECT_URI);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("scope", SCOPES);
  return new Response(null, {
    status: 302,
    headers: {
      location: authorize.toString(),
      "set-cookie": `ewm_lark_oauth_state=${state}; Path=/api/crm/communications/callback; Max-Age=600; Secure; HttpOnly; SameSite=Lax`,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
};

