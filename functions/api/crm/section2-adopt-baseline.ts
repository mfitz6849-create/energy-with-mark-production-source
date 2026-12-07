import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { adoptLegacyAndApplySection2Once, BASELINE_LEDGER_ADOPTION_LIVE } from "../../section2-ledger-reconciliation.mjs";

const reply = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" }
});

// No GET or scheduled handler. Only direct owner-confirmed POST on an exact,
// existing canonical property host may adopt the proved legacy baseline.
// All SQL is hard-coded and pre-reviewed, never accepted from the request.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!["energywithmark.com.au", "energy-with-mark-business.pages.dev"].includes(url.hostname.toLowerCase()) ||
      !isOwnerApplicationHost(url.hostname)) {
    return reply({error:"Canonical owner host required."},404);
  }
  const owner = await requireOwner(request, env);
  if (!owner) return reply({error:"Owner access required."},401);
  if (request.headers.get("origin") !== url.origin ||
      request.headers.get("x-ewm-maintenance-intent") !== "adopt-verified-legacy-baseline-0014" ||
      request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json" ||
      (request.headers.get("sec-fetch-site") &&
       request.headers.get("sec-fetch-site") !== "same-origin")) {
    return reply({error:"Explicit same-origin owner confirmation required."},403);
  }
  const raw = await request.text();
  if (raw.length > 220) return reply({error:"Invalid confirmation."},400);
  let payload: unknown;
  try { payload = JSON.parse(raw); }
  catch { return reply({error:"Invalid confirmation."},400); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      (payload as { confirm?: unknown }).confirm !== "ADOPT_VERIFIED_BASELINE_AND_APPLY_0015_0016") {
    return reply({error:"Exact legacy adoption and Section 2 confirmation required."},400);
  }
  if (!BASELINE_LEDGER_ADOPTION_LIVE) {
    return reply({error:"Maintenance write not yet released after canonical tests.",schema_state_must_be_refreshed:true},409);
  }
  try {
    const result = await adoptLegacyAndApplySection2Once(env.DB);
    console.log("ewm_baseline_reconciliation_completed",result.state,owner.email);
    return reply({ok:true,...result,owner:owner.email});
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    const safe = /^section2_baseline_[a-z0-9_]+$/.test(message)
      ? message : "section2_baseline_held";
    console.error("ewm_baseline_reconciliation_held",safe);
    return reply({
      ok:false, error:safe,
      // A D1 batch might have committed before a post-commit audit fails.
      // Do not claim no database mutation; tell the owner to refresh inventory.
      schema_state_must_be_refreshed:true,
      retry_without_readback:false,
      customer_messages_sent:false
    },409);
  }
};
