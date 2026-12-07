import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { applySection2MigrationsOnce } from "../../section2-controlled-migration.mjs";

const response = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" }
});

// Deliberately POST-only and without a public GET/cron hook.
// The exact authenticated owner must explicitly invoke this controlled action.
// Cross-site requests, previews and public/anonymous visitors cannot trigger it.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (url.hostname.toLowerCase() !== "energywithmark.com.au" ||
      !isOwnerApplicationHost(url.hostname)) return response({error:"Production owner route required."},404);
  const owner = await requireOwner(request, env);
  if (!owner) return response({error:"Owner access required."},401);
  if (request.headers.get("origin") !== url.origin ||
      request.headers.get("x-ewm-maintenance-intent") !== "section2-reviewed-additive" ||
      request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    return response({error:"Explicit same-origin maintenance confirmation required."},403);
  }
  if (request.headers.get("sec-fetch-site") &&
      request.headers.get("sec-fetch-site") !== "same-origin") {
    return response({error:"Cross-origin maintenance request refused."},403);
  }
  const raw = await request.text();
  if (raw.length > 320) return response({error:"Invalid confirmation."},400);
  let approval: unknown;
  try { approval = JSON.parse(raw); } catch { return response({error:"Invalid confirmation."},400); }
  if (!approval || typeof approval !== "object" || Array.isArray(approval) ||
      (approval as {confirm?:string}).confirm !== "APPLY_SECTION2_MIGRATIONS_0014_0016") {
    return response({error:"Exact Section 2 release confirmation required."},400);
  }
  try {
    const result = await applySection2MigrationsOnce(env.DB);
    // Do not return customer records or secrets. Store the recovery bookmark in
    // the owner-controlled release register, not public telemetry.
    console.log("ewm_section2_migration_owner_invoked", result.state, result.changed ? "changed" : "unchanged");
    return response({ok:true, ...result, owner:owner.email});
  } catch(error) {
    const message = error instanceof Error ? error.message : "migration_failed";
    const code = /^section2_[a-z0-9_]+$|^d1_migration_capability_missing$/.test(message)
      ? message : "section2_migration_failed";
    console.error("ewm_section2_migration_held",code);
    return response({ok:false,error:code, customer_messages_sent:false},409);
  }
};
