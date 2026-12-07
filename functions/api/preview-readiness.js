import { isProjectPreviewHost } from "../preview-d1-isolation.mjs";
import { readPreviewReadiness } from "../preview-readiness-policy.mjs";

// Public structural diagnostics for Preview only; no customer data or secrets.
export const onRequestGet = async ({ request, env }) => {
  const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" };
  if (!isProjectPreviewHost(new URL(request.url).hostname)) {
    return Response.json({ error: "not_found" }, { status: 404, headers });
  }
  const result = await readPreviewReadiness(env);
  return Response.json(result, { status: result.ready ? 200 : 503, headers });
};
