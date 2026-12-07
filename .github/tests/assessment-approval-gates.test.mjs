import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  assessmentReportApprovalBlock, assessmentReportReviewIsHeld,
  latestAssessmentReviewDecision, assessmentEvidenceChangedAfterReport,
  evidenceChangeSinceReportSql
} from "../../functions/assessment-approval-gates.mjs";

const reportId="10000000-0000-4000-8000-000000000001";
const otherId="10000000-0000-4000-8000-000000000002";
const hash="a".repeat(64);
const event=(decision,at,id=reportId,sha=hash)=>({
  id:decision+"-"+at,event_type:"assessment_report_owner_review_decision",
  occurred_at:at,
  details_json:JSON.stringify({report_id:id,report_sha256:sha,decision})
});

test("a hold blocks owner approval until a later explicit resume for the identical PDF",()=>{
  const hold=event("hold","2026-10-29T09:01:00.000Z");
  const resume=event("resume","2026-10-29T09:02:00.000Z");
  assert.equal(latestAssessmentReviewDecision([hold],reportId,hash),"hold");
  assert.equal(assessmentReportApprovalBlock("hold"),"owner_review_hold");
  assert.equal(assessmentReportReviewIsHeld("hold"),true);
  assert.equal(latestAssessmentReviewDecision([hold,resume],reportId,hash),"resume");
  assert.equal(assessmentReportApprovalBlock("resume"),null);
  assert.equal(assessmentReportReviewIsHeld("resume"),false);
  const again=event("hold","2026-10-29T09:03:00.000Z");
  assert.equal(latestAssessmentReviewDecision([resume,again,hold],reportId,hash),"hold");
});

test("decisions for other reports, altered report hashes, or malformed JSON cannot release a hold",()=>{
  const hold=event("hold","2026-10-29T09:01:00.000Z");
  const decoy=event("resume","2026-10-29T09:09:00.000Z",otherId);
  const wrongHash=event("resume","2026-10-29T09:12:00.000Z",reportId,"b".repeat(64));
  assert.equal(latestAssessmentReviewDecision([hold,decoy,wrongHash,{details_json:"garbage",occurred_at:"2026-10-29T09:15:00.000Z"}],reportId,hash),"hold");
  assert.equal(assessmentReportApprovalBlock("request_revision"),"owner_requested_report_change");
  assert.equal(assessmentReportApprovalBlock("reject"),"owner_requested_report_change");
  assert.equal(assessmentReportApprovalBlock(null),null);
});

test("stale source evidence and owner bill review after PDF creation block approval",async()=>{
  const calls=[];
  const db={prepare(sql){
    calls.push({sql});
    return {bind(...values){
      calls[calls.length-1].values=values;
      return {first:async()=>({stale:1})}
    }};
  }};
  assert.equal(await assessmentEvidenceChangedAfterReport(db,reportId,"2026-10-29T09:00:00.000Z"),true);
  assert.deepEqual(calls[0].values,[reportId,"2026-10-29T09:00:00.000Z",reportId,"2026-10-29T09:00:00.000Z"]);
  for(const marker of ["bill_documents","customer_bill_documents_received","owner_bill_document_removed","owner_bill_source_facts_reviewed"])
    assert.match(evidenceChangeSinceReportSql,new RegExp(marker));
  const cleanDb={prepare:()=>({bind:()=>({first:async()=>null})})};
  assert.equal(await assessmentEvidenceChangedAfterReport(cleanDb,reportId,"2026-10-29T09:00:00Z"),false);
  assert.equal(await assessmentEvidenceChangedAfterReport(cleanDb,reportId,"not-date"),true);
});

test("approval, review, report view and CRM all use the same hold policy",async()=>{
  const [approve,review,report,crm]=await Promise.all([
    "functions/api/crm/assessment-approve.ts",
    "functions/api/crm/assessment-review.ts",
    "functions/api/crm/assessment-report.ts",
    "crm.js"
  ].map(p=>readFile(new URL("../../"+p,import.meta.url),"utf8")));
  assert.match(approve,/assessmentReportApprovalBlock\(latestReview\)/);
  assert.match(approve,/assessmentEvidenceChangedAfterReport\(env\.DB,r\.enquiry_id,r\.created_at\)/);
  assert.match(review,/decision==="resume"/);
  assert.match(review,/latestAssessmentReviewDecision/);
  assert.match(report,/review_hold:assessmentReportReviewIsHeld\(reviewDecision\)/);
  assert.match(crm,/button\.disabled=Boolean\(report\.review_hold\)/);
  assert.match(crm,/\["resume","Resume review after checking evidence"\]/);
  assert.match(crm,/handoffInput\.type="hidden"/);
  assert.match(crm,/JSON\.parse\(await manifestFile\.text\(\)\)/);
  assert.doesNotMatch(crm,/Paste handoff_id from the prepared JSON/);
});
