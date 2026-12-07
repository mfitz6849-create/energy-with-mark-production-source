import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { warmupSendLimit } from "../../functions/outreach-warmup-policy.mjs";
const [api, ui, worker, migration, followups, markup] = await Promise.all([
  readFile(new URL("../../functions/api/crm/acquisition-workspace.ts", import.meta.url), "utf8"),
  readFile(new URL("../../crm/acquisition/acquisition.js", import.meta.url), "utf8"),
  readFile(new URL("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js", import.meta.url), "utf8"),
  readFile(new URL("../../migrations/0019_acquisition_outreach_deliveries.sql", import.meta.url), "utf8"),
  readFile(new URL("../../migrations/0020_acquisition_reengagement_followups.sql", import.meta.url), "utf8"),
  readFile(new URL("../../crm/acquisition/advanced/index.html", import.meta.url), "utf8")
]);
test("email campaign activation is explicit and provider-gated", () => {
  assert.match(api, /action==="set_campaign_status"/);
  assert.match(api, /LARK_APP_SECRET/);
  assert.match(ui, /Activate email campaign/);
  assert.match(worker, /c\.status='active' AND c\.channel='email'/);
});
test("scheduled acquisition sends are bounded, idempotent, and evidence-backed", () => {
  assert.match(worker, /warmupSendLimit\(/);
  assert.equal(warmupSendLimit().cap, 20, "unverified sender allowance stays at the conservative 20-per-day cap");
  assert.match(worker, /inAcquisitionSendWindow/);
  assert.match(worker, /INSERT OR IGNORE INTO acquisition_outreach_deliveries/);
  assert.match(worker, /provider_message_id/);
  assert.match(migration, /draft_id TEXT NOT NULL UNIQUE/);
  assert.match(migration, /'sending','sent','uncertain','held'/);
});

test("previous-enquiry re-engagement allows one initial contact and at most two contextual follow-ups",()=>{
 assert.match(api,/schedule_reengagement_followup/);
 assert.match(api,/next<1\|\|next>2/);
 assert.match(api,/prospect\.campaign_id!==campaignId/);
 assert.match(api,/follow_up_number=0/);
 assert.match(api,/a\.event_type IN \('reply_received','declined','unsubscribed','consultation_booked'\)/);
 assert.match(ui,/Schedule contextual follow-up/);
 assert.match(ui,/Why is this follow-up useful now/);
 assert.match(followups,/follow_up_number BETWEEN 0 AND 2/);
 assert.match(followups,/send_after TEXT/);
 assert.match(worker,/d\.send_after<=\?/);
 assert.match(worker,/a\.evidence_class='provider_confirmed'/);
 assert.match(markup,/at most two individually justified follow-ups/);
});
