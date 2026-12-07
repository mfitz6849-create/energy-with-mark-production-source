import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {assessmentApprovalCommitMatches,commitAssessmentApproval}
  from "../../functions/assessment-approval-commit.mjs";
import {summarizeAssessmentDelivery}
  from "../../crm/assessment-delivery-status.mjs";

const expected={
  requestId:"assessment:fictional:approval",reportId:"00000000-0000-4000-8000-000000000001",
  enquiryId:"00000000-0000-4000-8000-000000000002",
  reportHash:"a".repeat(64),approvalHash:"b".repeat(64),
  emlHash:"c".repeat(64),recipient:"test@example.test"
};
const matching=()=>({
  queue:{request_id:expected.requestId,enquiry_id:expected.enquiryId,
    report_sha256:expected.reportHash,approval_sha256:expected.approvalHash,
    eml_sha256:expected.emlHash,recipient_email:expected.recipient,status:"queued"},
  report:{id:expected.reportId,enquiry_id:expected.enquiryId,
    sha256:expected.reportHash,status:"approved"},
  audit:{id:"assessment-delivery-approved:"+expected.requestId,
    event_type:"assessment_delivery_approved",enquiry_id:expected.enquiryId,
    details_json:JSON.stringify({
      request_id:expected.requestId,report_id:expected.reportId,
      report_sha256:expected.reportHash,approval_sha256:expected.approvalHash,
      customer_contacted:false
    })}
});
function fakeDb(rows, batchBehaviour) {
  const queries=[];
  return {
    queries,
    batch:async(stmts)=>batchBehaviour(stmts),
    prepare(sql){return {bind(...values){
      queries.push({sql,values});
      return {first:async()=>{
        if(sql.includes("FROM assessment_delivery_queue"))return rows.queue;
        if(sql.includes("FROM assessment_reports"))return rows.report;
        if(sql.includes("FROM activity_events"))return rows.audit;
        throw Error("Unexpected query");
      }};
    }}}
  };
}
const statements=[{kind:"queue"},{kind:"report"},{kind:"audit"}];

test("D1 metadata with trigger-counted or ambiguous writes is safe when all exact records are verified",async()=>{
 const rows=matching();
 const db=fakeDb(rows,async()=>[
   {success:true,meta:{changes:3}}, {success:true,meta:{changes:2}}, {success:true,meta:{changes:1}}
 ]);
 const result=await commitAssessmentApproval(db,{statements,...expected});
 assert.deepEqual(result,{confirmed:true,requestId:expected.requestId});
 assert.equal(db.queries.length,3);
 assert.equal(db.queries[0].values[0],expected.requestId);
});
test("if a batch reports an error after exact commit, do not falsely tell the owner approval failed",async()=>{
 const db=fakeDb(matching(),async()=>{throw Error("ambiguous delivery confirmation")});
 assert.equal((await commitAssessmentApproval(db,{statements,...expected})).confirmed,true);
});
test("never acknowledge a queue without matching report and owner audit, or with altered hashes",async()=>{
 const base=matching();
 for(const modify of [
  x=>{x.report=null},
  x=>{x.audit=null},
  x=>{x.queue.approval_sha256="z".repeat(64)},
  x=>{x.audit.details_json=JSON.stringify({request_id:expected.requestId,customer_contacted:true})},
  x=>{x.queue=null},
  x=>{x.report.status="owner_review"}
 ]) {
   const rows=matching();modify(rows);
   assert.equal(assessmentApprovalCommitMatches(rows.queue,rows.report,rows.audit,expected),false);
   const db=fakeDb(rows,async()=>[{success:true,meta:{changes:1}}]);
   await assert.rejects(
     commitAssessmentApproval(db,{statements,...expected}),
     /approval_queue_not_confirmed/
   );
 }
});
test("provider acceptance and Sent confirmation have distinct labels",()=>{
 const accepted=summarizeAssessmentDelivery({status:"accepted_by_lark"});
 const confirmed=summarizeAssessmentDelivery({status:"sent_confirmed",sent_confirmed_at:"2026-10-30T02:00:00.000Z"});
 assert.match(accepted.label,/confirmation pending/);
 assert.doesNotMatch(accepted.label,/confirmed in Sent/);
 assert.match(confirmed.label,/confirmed in Sent/);
});
test("a claimed Sent status without a receipt time never counts as confirmed customer delivery",()=>{
 const without=summarizeAssessmentDelivery({status:"sent_confirmed"});
 const invalid=summarizeAssessmentDelivery({status:"sent_confirmed",sent_confirmed_at:"invalid"});
 const confirmed=summarizeAssessmentDelivery({
   status:"sent_confirmed",sent_confirmed_at:"2026-11-05T23:00:00.000Z"
 });
 for(const value of [without,invalid]){
   assert.equal(value.requiresAction,true);
   assert.match(value.label,/needs verification/);
   assert.doesNotMatch(value.label,/confirmed in Sent/);
   assert.match(value.detail,/exact Lark receipt/);
 }
 assert.equal(confirmed.requiresAction,false);
 assert.match(confirmed.label,/confirmed in Sent/);
 assert.match(confirmed.detail,/Confirmed/);
});
test("held or uncertain deliveries explain next steps, and evidence hold is not a generic error",()=>{
 const changed=summarizeAssessmentDelivery({status:"held",error_code:"assessment_evidence_changed_after_approval"});
 assert.equal(changed.requiresAction,true);
 assert.match(changed.detail,/electricity-bill evidence/);
 assert.match(changed.detail,/will not automatically restart/);
 const uncertain=summarizeAssessmentDelivery({status:"uncertain",error_code:"send_uncertain"});
 assert.equal(uncertain.requiresAction,true);
 assert.match(uncertain.detail,/Check Lark/);
});
test("approval endpoint awaits read-back rather than assuming meta.changes=1, and CRM renders actionable status",async()=>{
 const [approve,report,crm]=await Promise.all([
 "functions/api/crm/assessment-approve.ts",
 "functions/api/crm/assessment-report.ts",
 "crm.js"
 ].map(path=>readFile(new URL("../../"+path,import.meta.url),"utf8")));
 assert.match(approve,/await commitAssessmentApproval\(env\.DB/);
 assert.doesNotMatch(approve,/result\.some\(x=>Number\(x\.meta\?\.changes\?\?0\)!==1\)/);
 assert.match(report,/"assessment_evidence_changed_after_approval"/);
 assert.match(report,/"email_permission_changed"/);
 assert.match(crm,/summarizeAssessmentDelivery\(delivery\)/);
 assert.match(crm,/Check the Lark Sent folder and CRM audit before any resend/);
});
