import { requireOwner, type Env } from "../../_auth";
import { ownerReturnPath } from "./owner-session-policy.mjs";

const headers = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const requestUrl = new URL(request.url);
  const destination = new URL(ownerReturnPath(requestUrl.searchParams.get("return")), requestUrl.origin);
  const owner = await requireOwner(request, env);

  if (owner) {
    return new Response(null, { status: 303, headers: { ...headers, location: destination.toString() } });
  }

  const teamDomain = (env.CF_ACCESS_TEAM_DOMAIN ?? "")
    .trim()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  const audience = (env.CF_ACCESS_AUD ?? "").trim();
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(teamDomain) || !audience) {
    return Response.json({ error: "Owner sign-in is not configured." }, { status: 503, headers });
  }

  // Cloudflare's login route is keyed by the Access app audience, then returns to the allowed CRM path.
  const loginURL = new URL(`/cdn-cgi/access/login/${encodeURIComponent(audience)}`, `https://${teamDomain}`);
  loginURL.searchParams.set("redirect_url", destination.toString());
  return new Response(null, { status: 302, headers: { ...headers, location: loginURL.toString() } });
};
