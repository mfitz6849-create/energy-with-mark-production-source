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

test("A recorded follow-up review flag is not evidence of a booked appointment",()=>{
 const row={...base,report_id:"r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1,follow_up_planned:1};
 const state=assessmentActivationStage(row);
 assert.match(state.label,/follow-up review flagged/);
 assert.match(state.next,/No appointment is confirmed/);
 const out=summarizeAssessmentActivation([row]);
 assert.equal(out.counts.follow_up_review_flags,1);
 assert.equal(out.counts.follow_up_planned,1);
 assert.equal(summarizeAssessmentActivation([{...row,receipt_confirmed:0}]).counts.follow_up_review_flags,0);
});

test("Closed cases preserve historical counts and do not become new intake or follow-up actions",()=>{
 const closed={...base,enquiry_status:"closed_not_proceeding"};
 const delivered={...closed,report_id:"r",report_status:"sent",delivery_status:"sent_confirmed",receipt_confirmed:1,follow_up_planned:1};
 assert.equal(assessmentActivationStage(closed).key,"closed");
 assert.equal(assessmentActivationStage(delivered).key,"closed");
 assert.equal(assessmentActivationStage(delivered).verifiedSend,true);
 const result=summarizeAssessmentActivation([closed,delivered,{...base,enquiry_status:"new"}]);
 assert.equal(result.counts.enquiries,3);assert.equal(result.counts.active_enquiries,1);
 assert.equal(result.counts.closed_enquiries,2);assert.equal(result.counts.sent_confirmed,1);
 assert.equal(result.counts.follow_up_review_flags,0);
 for(const status of ["closed","declined","complete"," CLOSED_NOT_PROCEEDING "])
  assert.equal(assessmentActivationStage({...base,enquiry_status:status}).key,"closed");
});
test("Closed enquiries with outstanding delivery evidence retain an explicit reconciliation action",()=>{
 for(const q of ["queued","sending","accepted_by_lark","held","uncertain","sent_confirmed"]){
  const row={...base,enquiry_status:"closed",report_id:"r",report_status:"approved",delivery_status:q};
  const state=assessmentActivationStage(row);
  assert.equal(state.key,"closed_delivery_review",q);assert.equal(state.verifiedSend,false);
  assert.match(state.next,/Do not initiate new customer contact/);
  assert.equal(summarizeAssessmentActivation([row]).counts.closed_delivery_reviews,1);
 }
});
test("Assessment attention list excludes only closed historical records and retains delivery reconciliation",async()=>{
 const ui=await readFile(new URL("../../crm/assessment-activation.mjs",import.meta.url),"utf8");
 assert.match(ui,/x\?\.key!=="closed"/);
 assert.match(ui,/closed_delivery_review:0/);
 assert.match(ui,/No active assessment or delivery-review action/);
});
