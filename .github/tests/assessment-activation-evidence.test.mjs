import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {assessmentActivationStage,summarizeAssessmentActivation}
  from "../../functions/assessment-activation-policy.mjs";

const id="12345678-1234-4123-8123-123456789012";
const base={enquiry_id:id,reference:"EWM-001",bill_count:0,owner_checked_facts:0,
  handoff_prepared:0,report_id:null,report_status:null,synthetic_report:0,
  delivery_status:null,receipt_confirmed:0,follow_up_planned:0};
const stage=(change)=>assessmentActivationStage({...base,...change});
test("owner can see the next evidence-backed action at each assessment milestone",()=>{
  assert.equal(stage({}).key,"intake");
  assert.equal(stage({bill_count:1}).key,"bill_received");
  assert.equal(stage({bill_count:1,owner_checked_facts:1}).key,"facts_reviewed");
  assert.equal(stage({handoff_prepared:1}).key,"handoff");
  assert.equal(stage({report_id:"r",report_status:"owner_review"}).key,"owner_review");
  assert.equal(stage({report_id:"r",report_status:"rejected"}).key,"revision");
  assert.equal(stage({report_id:"r",report_status:"approved",delivery_status:"queued"}).key,"delivery_queued");
  assert.equal(stage({report_id:"r",report_status:"approved",delivery_status:"held"}).key,"delivery_held");
  assert.equal(stage({report_id:"r",report_status:"approved",delivery_status:"accepted_by_lark"}).key,"delivery_accepted_by_lark");
  assert.equal(stage({report_id:"r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1}).key,"sent_confirmed");
  assert.equal(stage({report_id:"r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1,follow_up_planned:1}).key,"follow_up_planned");
});
test("sent evidence requires matching saved report and receipt; fictional records are not real progress",()=>{
  assert.equal(stage({report_id:"r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:0}).verifiedSend,false);
  assert.equal(stage({report_id:"r",report_status:"approved",delivery_status:"sent_confirmed",receipt_confirmed:1}).verifiedSend,false);
  assert.equal(stage({report_id:"r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1,synthetic_report:1}).verifiedSend,false);
  const rows=[
    {...base,reference:"real",report_id:"real-r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1},
    {...base,reference:"test",enquiry_id:"12345678-1234-4123-8123-123456789013",
       report_id:"fixture-r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1,synthetic_report:1}
  ];
  const out=summarizeAssessmentActivation(rows);
  assert.equal(out.counts.returned,1);
  assert.equal(out.counts.sent_confirmed,1);
  assert.equal(out.counts.follow_up_planned,0);
  assert.equal(summarizeAssessmentActivation(null).counts.enquiries,0);
});
test("read-only activation endpoint checks owner identity and handles lazily-created queue tables",async()=>{
  const source=await readFile(new URL("../../functions/api/crm/assessment-activation.ts",import.meta.url),"utf8");
  assert.match(source,/isOwnerApplicationHost\(host\)/);
  assert.match(source,/await requireOwner\(request,env\)/);
  assert.match(source,/const queueAvailable=names.has\("assessment_delivery_queue"\)/);
  assert.match(source,/const receiptAvailable=names.has\("assessment_delivery_receipts"\)/);
  assert.match(source,/synthetic_test_marker/);
  assert.match(source,/artifact_origin/);
  assert.match(source,/rr\.enquiry_id=e\.id/);
  assert.match(source,/dr\.provider_message_id=q\.provider_message_id/);
  assert.match(source,/source:"production_database_read_only"/);
  assert.match(source,/messages_sent_by_check:0/);
  assert.doesNotMatch(source,/env\.DB\.batch\(|fetch\(["']https:|\.run\(\)/);
});
test("owner CRM panel is read-only and does not silently inflate status when evidence is unavailable",async()=>{
  const [html,ui,css]=await Promise.all([
    readFile(new URL("../../crm/index.html",import.meta.url),"utf8"),
    readFile(new URL("../../crm/assessment-activation.mjs",import.meta.url),"utf8"),
    readFile(new URL("../../crm.css",import.meta.url),"utf8")
  ]);
  assert.match(html,/id="assessment-activation"/);
  assert.match(html,/assessment-activation\.mjs/);
  assert.match(ui,/fetch\("\/api\/crm\/assessment-activation"/);
  assert.match(ui,/No production assessment counts can be confirmed/);
  assert.match(ui,/selectAssessmentAttention/);
  assert.match(css,/\.assessment-activation-item/);
  assert.doesNotMatch(ui,/\bPOST\b|\bPATCH\b|innerHTML|sendMail/);
});
