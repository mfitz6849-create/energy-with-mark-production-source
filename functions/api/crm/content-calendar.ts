import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { contentBatchCanonical, validateContentBatch } from "../../content-calendar-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
const authorized = async (request: Request, env: Env) => isOwnerApplicationHost(new URL(request.url).hostname) ? requireOwner(request, env) : null;
const digest = async (value: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map(x => x.toString(16).padStart(2, "0")).join("");

async function loadBatches(env: Env) {
  const result = await env.DB.prepare(`SELECT batch_id,name,content_json,content_sha256,state,created_by,created_at,approved_by,approved_at,approved_sha256 FROM social_content_batches ORDER BY created_at DESC,batch_id DESC LIMIT 50`).all<{batch_id:string;name:string;content_json:string;content_sha256:string;state:string;created_by:string;created_at:string;approved_by:string|null;approved_at:string|null;approved_sha256:string|null}>();
  return (result.results ?? []).flatMap(row => {
    try {
      const details = JSON.parse(row.content_json) as { batch_id?: string; name?: string; items?: unknown[] };
      if (details.batch_id !== row.batch_id || details.name !== row.name || !Array.isArray(details.items) || details.items.length !== 10) return [];
      const approved = row.state === "approved_for_scheduling" && row.approved_sha256 === row.content_sha256;
      return [{ batch_id: row.batch_id, name: row.name, items: details.items, sha256: row.content_sha256, created_at: row.created_at, state: approved ? row.state : "draft", approval: approved ? { owner_email: row.approved_by, approved_at: row.approved_at, sha256: row.approved_sha256 } : null, external_status: "not_scheduled" }];
    } catch { return []; }
  });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await authorized(request, env))) return json({ error: "Owner access required." }, 401);
  try { return json({ batches: await loadBatches(env), publishing: "not_connected_to_this_page" }); }
  catch (error) { console.error("Content calendar read failed", error instanceof Error ? error.message : "unknown_error"); return json({ error: "Content batches could not be loaded." }, 503); }
};

// The legacy ten-post calendar is preserved for historical readback only.
// The exact-media Social workspace is the single active approval path.
// POST is intentionally disabled: no old batch can start a parallel queue.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await authorized(request, env))) return json({ error: "Owner access required." }, 401);
  return json({
    error: "This earlier content calendar is read-only. Use /crm/social/ for new briefs, exact-media approval and publishing work orders.",
    active_workspace: "/crm/social/",
    historical_records_preserved: true,
    external_publication_started: false
  }, 409);
};
