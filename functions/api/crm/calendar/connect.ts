import {resolveCalendarSettings} from "../../../calendar-env.mjs";
import { requireOwner, type Env } from "../../../_auth";
import { buildAuthorizationUrl, createOAuthState } from "./_oauth.js";

const HOST = "energywithmark.com.au";
const COOKIE = "ewm_google_calendar_state";
const COOKIE_PATH = "/api/crm/calendar/callback";
const noStore = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (url.hostname.toLowerCase() !== HOST) return new Response("Not found.", { status: 404, headers: noStore });
  if (!(await requireOwner(request, env))) return new Response("Owner access required.", { status: 401, headers: noStore });
  const {settings, configured}=resolveCalendarSettings(env);
  if (!configured) return Response.redirect(url.origin + "/crm/calendar-setup/?calendar=not_configured", 303);
  const state = createOAuthState();
  return new Response(null, {
    status: 302,
    headers: {
      ...noStore,
      location: buildAuthorizationUrl(settings.client_id, state),
      "set-cookie": `${COOKIE}=${state}; Path=${COOKIE_PATH}; Max-Age=600; Secure; HttpOnly; SameSite=Lax`,
    },
  });
};
