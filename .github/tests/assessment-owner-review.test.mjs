import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {makeOwnerAssessmentReviewSummary} from "../../crm/assessment-owner-review.mjs";

const fixture=JSON.parse(await readFile(new URL("../../crm/fixtures/stage3c-fictional-manifest.json",import.meta.url),"utf8"));

test("readable owner review answers savings, size and cost before technical details",()=>{
 const result=makeOwnerAssessmentReviewSummary(fixture);
 assert.equal(result.ok,true);
 assert.deepEqual(result.primary.map(x=>x.label),[
   "How much could I save?","What size might I need?","How much might it cost?"
 ]);
 assert.equal(result.additional.length,7);
 assert.equal(result.scenarios.length,2);
 assert.equal(result.requests.length,1);
 assert.equal(result.installerChecks.length,2);
 assert.ok(result.disclaimer.includes("not the PDF itself"));
});

test("unverified and fictional reports show prominently before approval and never pretend a test is a customer assessment",()=>{
 const result=makeOwnerAssessmentReviewSummary(fixture);
 assert.ok(result.warnings.some(x=>x.includes("unverified")));
 assert.ok(result.warnings.some(x=>x.includes("Fictional internal test material")));
 assert.ok(result.warnings.some(x=>x.includes("No separate assumption list")));
});

test("malformed values and unexpected extra identifiers do not become owner-review output",()=>{
 const report={...fixture, customer:{name:"Private Jane",email:"private@example.com"},
   decision_answers:{...fixture.decision_answers,
     annual_savings:"<script>alert('unsafe')</script>",
     suitable_system_size:{secret:"Only inside unsafe field"},
     indicative_installed_cost:"X".repeat(3000)},
   scenario_comparison:[{label:"<svg onload=alert(1)>",kind:"solar",outcome_summary:"Possible, pending verification."}],
   proposal_readiness:{...fixture.proposal_readiness,
     requested_evidence:[{title:"Private source",why_needed:"<img src=x onerror=alert(1)>",safe_method:"bill_or_document"}]
   }};
 const result=makeOwnerAssessmentReviewSummary(report);
 assert.equal(result.primary[1].value,"Not provided.");
 assert.equal(result.primary[2].value.length,1200);
 assert.equal(result.scenarios[0].label,"<svg onload=alert(1)>");
 assert.equal(JSON.stringify(result).includes("private@example.com"),false);
 assert.equal(JSON.stringify(result).includes("Private Jane"),false);
 // The CRM renderer creates text nodes only, not innerHTML.
});

test("the CRM places the plain-language review before optional raw JSON, without modifying approval API gates",async()=>{
 const [crm,approve]=await Promise.all([
   readFile(new URL("../../crm.js",import.meta.url),"utf8"),
   readFile(new URL("../../functions/api/crm/assessment-approve.ts",import.meta.url),"utf8")
 ]);
 assert.match(crm,/displayOwnerAssessmentSummary\(ownerSummary,makeOwnerAssessmentReviewSummary\(manifest\)\)/);
 assert.match(crm,/Technical report manifest \(audit information\)/);
 assert.match(crm,/reviewDetails\.append\(technicalManifest\)/);
 assert.match(crm,/button\.disabled=Boolean\(report\.review_hold\)/);
 assert.match(crm,/manifest\.report_sha256!==report\.sha256/);
 assert.match(approve,/assessmentEvidenceChangedAfterReport/);
 assert.match(approve,/assessmentReportApprovalBlock/);
 assert.match(approve,/Number\(r\.contact_consent\)!==1/);
 assert.match(approve,/status:"queued"/);
 assert.doesNotMatch(crm,/ownerSummary\.innerHTML/);
});
