import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import { acquisitionDraftEligible, inAcquisitionSendWindow, prioritizeCampaignDrafts, hasOutstandingProspectDeliveryHold } from "../src/acquisition-outreach.js";
import {initialPlan,EXISTING_CAMPAIGN_ID,GAME_ON_CAMPAIGN_ID} from "../../../functions/campaign-directions.mjs";
import { runScheduledAcquisitionOutreach } from "../src/index.js";
import { warmupSendLimit } from "../../../functions/outreach-warmup-policy.mjs";
const now = new Date("2026-10-26T22:00:00.000Z");
const sample = {
  organization_name: "Northern Plains Community Club",
  contact_email: "energy@example.org.au",
  contact_role: "Facilities Manager",
  source_url: "https://example.org.au/facilities",
  source_checked_at: "2026-10-25T00:00:00.000Z",
  contact_basis: "verified_business_relevance",
  contact_evidence: "Owner reviewed the published role and relevance.",
  contact_address_source_url: "https://example.org.au/contact",
  contact_expectation_evidence: "The organisation publishes this role address for facility enquiries.",
  contact_suppressed: 0,
  status: "researched",
  campaign_status: "active",
  campaign_channel: "email",
  campaign_id: "cbaf5fd6-8647-46e1-a426-b7f854c94d77",
  cta_url: "https://energywithmark.com.au/calculator/"
};

test("only current, eligible email drafts in an active campaign can be sent", () => {
  assert.equal(acquisitionDraftEligible(sample, now), true);
  assert.equal(acquisitionDraftEligible({...sample, campaign_status: "draft"}, now), false);
  assert.equal(acquisitionDraftEligible({...sample, campaign_channel: "social"}, now), false);
  assert.equal(acquisitionDraftEligible({...sample, contact_suppressed: 1}, now), false);
  assert.equal(acquisitionDraftEligible({...sample, contact_basis: "none"}, now), false);
  assert.equal(acquisitionDraftEligible({...sample, source_checked_at: "2026-01-01T00:00:00Z"}, now), false);
});

test("scheduled sending stays within Melbourne weekday business hours", () => {
  assert.equal(inAcquisitionSendWindow(now), true);
  assert.equal(inAcquisitionSendWindow(new Date("2026-10-26T23:15:00.000Z")), true);
  assert.equal(inAcquisitionSendWindow(new Date("2026-10-27T07:00:00.000Z")), false);
  assert.equal(inAcquisitionSendWindow(new Date("2026-10-25T12:00:00.000Z")), false);
});

test("scheduled acquisition is disabled by default and waits for complete Sent history", async () => {
  const disabled = await runScheduledAcquisitionOutreach({}, now, true);
  assert.equal(disabled.status, "disabled");
  const incomplete = await runScheduledAcquisitionOutreach({ ACQUISITION_OUTREACH_ENABLED: "true" }, now, false);
  assert.equal(incomplete.status, "sent_history_incomplete");
});

test("delivery integration uses campaign activation, Lark send scope, idempotent claims, and confirmed results", async () => {
  const read = path => readFile(new URL(path, import.meta.url), "utf8");
  const [api, migration, worker, ui, markup, runtime] = await Promise.all([
    read("../../../functions/api/crm/acquisition-workspace.ts"),
    read("../../../migrations/0019_acquisition_outreach_deliveries.sql"),
    read("../src/acquisition-outreach.js"),
    read("../../../crm/acquisition/acquisition.js"),
    read("../../../crm/acquisition/index.html"),
    read("../src/index.js")
  ]);
  assert.match(api, /action==="set_campaign_status"/);
  assert.match(api, /mail:user_mailbox\.message:send/);
  assert.match(migration, /draft_id TEXT NOT NULL UNIQUE/);
  assert.match(migration, /'sending','sent','uncertain','held'/);
  assert.match(worker, /warmupSendLimit\(/);
  assert.equal(warmupSendLimit().cap, 20, "unverified sender allowance stays at the conservative 20-per-day cap");
  assert.match(worker, /INSERT OR IGNORE INTO acquisition_outreach_deliveries/);
  assert.match(worker, /c\.status='active' AND c\.channel='email'/);
  assert.match(worker, /mail:user_mailbox\.message:send/);
  assert.match(worker, /event_type,evidence_class/);
  assert.match(worker, /draft-release:/);
  assert.match(worker, /explicit_owner_draft_release/);
  assert.match(worker, /body_sha256/);
  const config=await read("../wrangler.jsonc");
  assert.match(config, /"ACQUISITION_OUTREACH_ENABLED": "false"/);
  assert.match(ui, /Activate email campaign/);
  assert.match(markup, /Existing campaign records, approvals and sending settings are preserved/);
  assert.match(markup, /not proof that customer emails have been sent/);
  assert.match(runtime, /ACQUISITION_OUTREACH_ENABLED !== "true"/);
  assert.match(runtime, /sentHistoryReady !== true/);
  assert.match(runtime, /runScheduledAcquisitionOutreach\(env, new Date\(\), sentSync\.backfill_complete === true\)/);
});


test("the approved Game On campaign is visible despite an older backlog of generic drafts",()=>{
 const date=new Date("2026-11-10T02:45:00Z"),plan=initialPlan();
 const game=plan.campaigns.find(c=>c.id===GAME_ON_CAMPAIGN_ID);
 game.status="active";game.sending="owner_approved_campaign_scope";game.send_share=51;
 game.outreach_authorisation={approved_at:"2026-11-09T13:04:53Z",expires_at:"2026-12-09T13:04:53Z"};
 plan.campaigns[0].send_share=49;
 const generic={campaign_id:EXISTING_CAMPAIGN_ID,campaign_created_by:"system:owner-authorized-chatgpt",
  sector:"industrial",rank_in_segment:1,draft_created_at:"2026-11-06 09:00:00",id:"generic-business"};
 const genericClub={...generic,sector:"club",id:"wrong-club"};
 const grant={campaign_id:GAME_ON_CAMPAIGN_ID,campaign_created_by:"system:campaign-research-preparation",
  sector:"club",rank_in_segment:1,draft_created_at:"2026-11-10 06:46:00",id:"gameon-current-copy"};
 const rows=prioritizeCampaignDrafts([generic,genericClub,grant],plan,
  [{campaign_id:EXISTING_CAMPAIGN_ID,attempts:9}],20,date);
 assert.deepEqual(rows.map(x=>x.id),["gameon-current-copy"]);
 const fresh=prioritizeCampaignDrafts([generic,grant],plan,[],20,date);
 assert.deepEqual(fresh.map(x=>x.id),["generic-business","gameon-current-copy"]);
 assert.equal(prioritizeCampaignDrafts([grant],null,[],20,date).length,0,
  "missing owner authorisation cannot enable the new Game On sender");
 assert.equal(prioritizeCampaignDrafts([genericClub],null,[],20,date).length,0,
  "missing plan must never send an unapproved generic offer to a sports club");
});
test("multi-campaign queue is bounded per campaign and sector without changing evidence checks",async()=>{
 const src=await readFile(new URL("../src/acquisition-outreach.js",import.meta.url),"utf8");
 assert.match(src,/PARTITION BY d\.campaign_id,p\.sector/);
 assert.match(src,/rank_in_segment<=12/);
 assert.match(src,/campaign_quota_or_audience_hold/);
 assert.match(src,/prioritizeCampaignDrafts\(found\.results,directionPlan,used\.results,warmup\.cap,now\)/);
 assert.match(src,/crmContactStillEligible/);
 assert.match(src,/acquisitionDraftEligible/);
 assert.match(src,/body_sha256/);
 assert.match(src,/INSERT OR IGNORE INTO acquisition_outreach_deliveries/);
 assert.doesNotMatch(src,/ORDER BY COALESCE\(d\.send_after,d\.created_at\) ASC LIMIT 40/);
});

test("only an exact Lark delivery failure blocks future automated outreach to that prospect",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec(`CREATE TABLE acquisition_events (idempotency_key TEXT,event_type TEXT,evidence_class TEXT,created_by TEXT);
  CREATE TABLE acquisition_outreach_deliveries (prospect_id TEXT,provider_message_id TEXT,status TEXT,sent_at TEXT);
  CREATE INDEX sent_prospect_idx ON acquisition_outreach_deliveries(prospect_id,sent_at)
   WHERE status='sent' AND sent_at IS NOT NULL;
  CREATE UNIQUE INDEX event_key_idx ON acquisition_events(idempotency_key);`);
 const env={prepare(sql){const stmt=db.prepare(sql);return {
  bind(...args){return {first:async()=>stmt.get(...args)};}
 };}};
 assert.equal(await hasOutstandingProspectDeliveryHold(env,"prospect-1"),false);
 db.prepare("INSERT INTO acquisition_outreach_deliveries VALUES (?,?,?,?)")
  .run("prospect-1","lark-accepted-123","sent","2026-11-13T04:00:00Z");
 db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?)")
  .run("bounce:lark:lark-accepted-123","provider_blocked","provider_confirmed","scheduled-lark-bounce");
 assert.equal(await hasOutstandingProspectDeliveryHold(env,"prospect-1"),true);
 assert.equal(await hasOutstandingProspectDeliveryHold(env,"prospect-2"),false);
 // An unrelated provider incident is NOT a prospect-specific delivery failure.
 db.prepare("DELETE FROM acquisition_events").run();
 db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?)")
  .run("provider-temp-456","provider_blocked","provider_confirmed","scheduled-other-workflow");
 assert.equal(await hasOutstandingProspectDeliveryHold(env,"prospect-1"),false);
 assert.equal(await hasOutstandingProspectDeliveryHold(env,null),true);
 db.close();
});
