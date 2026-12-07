import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const native=read("../../functions/api/crm/native-agents.ts");
const approval=read("../../functions/api/crm/acquisition-workspace.ts");
const worker=read("../../workers/energy-with-mark-follow-up/src/native-agents.js");
const planner=read("../../crm/today/daily-planner.mjs");

test("Today excludes a stale native campaign approval after its held email was approved",()=>{
 assert.match(native,/j\.agent<>'business_manager' OR j\.kind<>'campaign_approval'/);
 assert.match(native,/j\.idempotency_key='campaign-review:'\|\|c\.id/);
 assert.match(native,/d\.status='held'/);
 assert.match(native,/json_extract\(d\.eligibility_snapshot_json,'\$\.owner_approval_pending'\)=1/);
 assert.match(native,/NOT EXISTS\(SELECT 1 FROM acquisition_outreach_deliveries/);
 assert.match(planner,/read\("\/api\/crm\/native-agents\?view=today"\)/);
});
test("Explicit one-email approval closes only the matching native task if no held drafts remain",()=>{
 assert.match(approval,/todayJobCompleted=false/);
 assert.match(approval,/status='completed',updated_at=CURRENT_TIMESTAMP/);
 assert.match(approval,/agent='business_manager' AND kind='campaign_approval'/);
 assert.match(approval,/status='waiting_owner' AND idempotency_key=\?/);
 assert.match(approval,/pending\.campaign_id=\? AND pending\.status='held'/);
 assert.match(approval,/NOT EXISTS \(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x\.draft_id=pending\.id\)/);
 assert.match(approval,/today_campaign_review_completed:todayJobCompleted/);
 assert.match(approval,/mail_sent:false/);
});
test("Independent scheduled reconciliation remains as recovery and does not send email",()=>{
 assert.match(worker,/syncCampaignOwnerDecisions\(db,"campaign_approval",review\)/);
 assert.match(worker,/resolved_old_campaign_decisions/);
});
