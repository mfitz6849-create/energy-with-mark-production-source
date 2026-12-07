import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { restoreMissingLarkIndexesOnce } from "../../section2-legacy-index-repair.mjs";

const respond = (value: unknown, status = 200) => Response.json(value, { status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" }
});

// Only a direct, explicit signed-owner POST on the two canonical property hosts
// can restore the exact two indices. Preview aliases and GET/cron cannot invoke this.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  if (!["energywithmark.com.au", "energy-with-mark-business.pages.dev"].includes(host) ||
      !isOwnerApplicationHost(host)) return respond({error:"Canonical owner host required."},404);
  const owner = await requireOwner(request, env);
  if (!owner) return respond({error:"Owner access required."},401);
  if (request.headers.get("origin") !== url.origin ||
      request.headers.get("x-ewm-maintenance-intent") !== "restore-lark-indexes-0011" ||
      request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json" ||
      (request.headers.get("sec-fetch-site") &&
       request.headers.get("sec-fetch-site") !== "same-origin")) {
    return respond({error:"Explicit same-origin owner approval required."},403);
  }
  const raw = await request.text();
  if (raw.length > 180) return respond({error:"Invalid confirmation."},400);
  let approval: unknown;
  try { approval = JSON.parse(raw); } catch { return respond({error:"Invalid confirmation."},400); }
  if (!approval || typeof approval !== "object" || Array.isArray(approval) ||
      (approval as {confirm?:string}).confirm !== "RESTORE_ONLY_TWO_LARK_INDEXES_0011") {
    return respond({error:"Exact index repair confirmation required."},400);
  }
  try {
    const receipt = await restoreMissingLarkIndexesOnce(env.DB);
    console.log("ewm_section2_lark_index_repair_completed",owner.email,receipt.state);
    return respond({ok:true, ...receipt, customer_messages_sent:false});
  } catch(err) {
    const message = err instanceof Error ? err.message : "unknown";
    const safe = /^section2_repair_[a-z0-9_]+$/.test(message)
      ? message : "section2_repair_held";
    console.error("ewm_section2_lark_index_repair_held",safe);
    return respond({ok:false,error:safe,customer_messages_sent:false},409);
  }
};
