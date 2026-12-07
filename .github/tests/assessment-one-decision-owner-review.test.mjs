import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {makeOwnerAssessmentReviewSummary} from "../../crm/assessment-owner-review.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const crm=read("../../crm.js"),html=read("../../crm/index.html"),css=read("../../crm.css");
const approve=read("../../functions/api/crm/assessment-approve.ts");
const readiness=read("../../functions/api/crm/assessment-approval-readiness.ts");

test("one finished-report card contains exact PDF, three main answers, covering email and approval",()=>{
 assert.match(crm,/One finished assessment · one approval/);
 assert.match(crm,/Read this exact assessment PDF/);
 assert.match(crm,/encodeURIComponent\(report\.id\)\+"&download=1"/);
 assert.match(crm,/The three answers to check in the actual PDF/);
 assert.match(crm,/mainTarget\.append\(extra\)/);
 assert.match(crm,/See options, assumptions and supporting figures/);
 assert.match(crm,/subjectLabel,coverLabel/);
 assert.match(crm,/Approve PDF and email · schedule delivery/);
 assert.match(crm,/button\.disabled=true/);
 assert.match(css,/min-height:52px/);
 assert.match(html,/crm\.js\?v=20261207-assessment-receipts1/);
});
test("technical manifests and correction actions remain optional but intact",()=>{
 assert.match(crm,/Technical report manifest \(audit information\)/);
 assert.match(crm,/reviewDetails\.append\(technicalManifest\)/);
 assert.match(crm,/corrections\.append\(review\)/);
 assert.match(crm,/Need changes or more evidence\?/);
 assert.match(crm,/action\.textContent=title/);
 assert.match(crm,/request_revision/);
 assert.match(crm,/Resume review after checking evidence/);
 assert.match(crm,/manifest\.handoff_id!==report\.handoff_id/);
 assert.match(crm,/manifest\.report_sha256!==report\.sha256/);
 assert.doesNotMatch(crm,/ownerSummary\.innerHTML/);
});
test("no extra approval and an owner cannot schedule without passing live checks",()=>{
 assert.match(crm,/assessment-approval-readiness\?report_id=/);
 assert.match(crm,/button\.disabled=Boolean\(report\.review_hold\)/);
 assert.match(crm,/if\(!response\.ok\)\{retryAllowed=\[400,422\]\.includes\(response\.status\);throw Error\(result\.error/);
 assert.match(crm,/queuedAssessmentReceiptConfirmed\(response\.status,result,report\.id\)/);
 assert.match(crm,/Refresh the assessment record before approving again/);
 assert.match(crm,/Approved and queued\. Provider confirmation is pending/);
 assert.doesNotMatch(crm,/window\.confirm\("Approve/);
 assert.match(approve,/assessmentEvidenceChangedAfterReport/);
 assert.match(approve,/latestAssessmentReviewDecision/);
 assert.match(approve,/if\(isFictionalAssessmentReport/);
 assert.match(approve,/Number\(r\.contact_consent\)!==1/);
 assert.match(approve,/assessmentAiSharingDecision/);
 assert.match(approve,/Lark mailbox/);
 assert.match(approve,/newer customer reply/);
 assert.match(approve,/commitAssessmentApproval/);
 assert.match(approve,/notBefore=new Date\(now\.getTime\(\)\+20\*60\*1000\)/);
 assert.match(approve,/customer_contacted:false/);
 assert.match(readiness,/pdfIntegrity,manifestValid,fictional/);
});
test("the manifest summary is a guide, never independent PDF verification",()=>{
 const input={schema:"ewm-chatgpt-assessment-manifest/v1",decision_answers:{
 annual_savings:"$1,000–$1,500 estimated",suitable_system_size:"6.6 kW indicative",
 indicative_installed_cost:"$8,000–$12,000 indicative"
 }};
 const result=makeOwnerAssessmentReviewSummary(input);
 assert.equal(result.ok,true);
 assert.equal(result.primary.length,3);
 assert.match(result.disclaimer,/not the PDF itself/);
 assert.ok(result.warnings.length>0);
});
