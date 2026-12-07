import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {matchingQualifiedProposalReview} from "../../crm/proposals/proposal-qualified-review.mjs";
import {parseProposalLifecycleInput, extractProposalLifecycleEvent} from "../../functions/api/crm/proposal-lifecycle-policy.mjs";

const now=Date.now();
const assessment={request_id:"fictional-assessment",report_sha256:"c".repeat(64)};
const savedDraft={action:"draft_saved",opensolar_project_id:"OS-FICTIONAL",proposal_version:"v7",recorded_at:new Date(now-720_000).toISOString()};
const reviewedAt=new Date(now-360_000).toISOString();
const reviewInput={
 action:"installer_review_recorded",opensolar_project_id:"OS-FICTIONAL",proposal_version:"v7",
 qualified_reviewer_name:"Fictional Review Person",qualified_reviewer_role:"Qualified System Designer",
 review_source_reference:"Fictional source never used in production",
 review_summary:"The test reviewer inspected fictional design and price details, with no real customer or Class A contact.",
 reviewed_at:reviewedAt,
 technical_design_checked:true,electrical_and_network_checked:true,
 equipment_and_availability_checked:true,price_and_rebates_checked:true,
 owner_attested_review:true,
};
const parsed=parseProposalLifecycleInput(reviewInput);
assert.equal(parsed.ok,true,parsed.error??"review should parse");
const record={
 workflow:"proposal_lifecycle/v1",...parsed.value,
 enquiry_id:"fictional-enquiry",assessment_request_id:assessment.request_id,
 assessment_report_sha256:assessment.report_sha256,
 linked_draft_recorded_at:savedDraft.recorded_at,
 recorded_at:new Date(now-150_000).toISOString(),
 owner_email:"fictional-owner@example.invalid",
 provider_review_independently_verified:false,
 customer_message_sent:false,owner_authorized_delivery:false,
};
const query={opensolarProjectId:"OS-FICTIONAL",proposalVersion:"v7",assessment,savedDraft,nowMs:now};

test("Class A review cannot be recorded without source-backed identity, actual checks and review time",()=>{
 const invalid=[
  {owner_attested_review:false}, {qualified_reviewer_name:"X"},{qualified_reviewer_role:""},
  {review_source_reference:"guess"},{review_summary:"unclear"},
  {technical_design_checked:false},{electrical_and_network_checked:false},
  {equipment_and_availability_checked:false},{price_and_rebates_checked:false},
  {reviewed_at:"not a time"},{reviewed_at:new Date(now+3600_000).toISOString()},
  {opensolar_project_id:""},{proposal_version:""},
 ];
 for(const fields of invalid)assert.equal(parseProposalLifecycleInput({...reviewInput,...fields}).ok,false,JSON.stringify(fields));
 assert.equal(extractProposalLifecycleEvent(JSON.stringify(record)).action,"installer_review_recorded");
});

test("only exact current assessment, same saved draft and qualified review attestation can unblock version",()=>{
 assert.equal(matchingQualifiedProposalReview([record],query),record);
 assert.equal(matchingQualifiedProposalReview([],query),null);
 assert.equal(matchingQualifiedProposalReview([record],{...query,proposalVersion:"different"}),null);
 const changes=[
  {action:"ready_to_send"},{opensolar_project_id:"other"}, {proposal_version:"v8"},
  {assessment_request_id:"another"},{assessment_report_sha256:"e".repeat(64)},
  {linked_draft_recorded_at:new Date(now-1000000).toISOString()},
  {review_organisation:"Other installer"}, {qualified_reviewer_name:"No"}, {qualified_reviewer_role:"No"}, {review_summary:"No"}, {review_source_reference:"none"},
  {technical_design_checked:false},{electrical_and_network_checked:false},
  {equipment_and_availability_checked:false},{price_and_rebates_checked:false},
  {owner_attested_review:false},{provider_review_independently_verified:true},
  {customer_message_sent:true},{owner_authorized_delivery:true},
  {reviewed_at:new Date(now-900_000).toISOString()},
  {reviewed_at:"tomorrow"},{recorded_at:new Date(now+3600_000).toISOString()},
 ];
 for(const patch of changes)assert.equal(matchingQualifiedProposalReview([{...record,...patch}],query),null,JSON.stringify(patch));
});

test("server preserves historical Class A evidence but does not gate pre-contract PDF approval on qualified review",async()=>{
 const route=await readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts",import.meta.url),"utf8");
 const policy=await readFile(new URL("../../functions/api/crm/proposal-lifecycle-policy.mjs",import.meta.url),"utf8");
 const start=route.indexOf('if (parsed.value.action === "installer_review_recorded")');
 const ready=route.indexOf('if (parsed.value.action === "ready_to_send")');
 const stored=route.indexOf('const documentInsert = env.DB.prepare(',ready);
 const sentEvent=route.indexOf('const sentEventId = await proposalSentEventId(',stored);
 assert.ok(start>=0&&ready>start&&stored>ready&&sentEvent>stored);
 assert.ok(!route.slice(ready,stored).includes('matchingQualifiedProposalReview'));
 assert.ok(!route.slice(stored,sentEvent).includes('const confirmedReview = matchingQualifiedProposalReview'));
 assert.match(route,/Class A technical review is a post-contract stage/);
 assert.match(route,/provider_review_independently_verified: false/);
 assert.match(route,/customer_message_sent: false, owner_authorized_delivery: false/);
 assert.match(policy,/installer_review_recorded/);
 assert.match(policy,/owner_attested_review !== true/);
});
test("owner form shows qualified Class A review without claiming independent verification or sending a message",async()=>{
 const [page,ui]=await Promise.all([
  readFile(new URL("../../crm/proposals/index.html",import.meta.url),"utf8"),
  readFile(new URL("../../crm/proposals/proposals.js",import.meta.url),"utf8")
 ]);
 assert.match(page,/id="class-a-review-form"/);
 for(const field of ["qualified_reviewer_name","qualified_reviewer_role","review_source_reference",
   "review_summary","technical_design_checked","electrical_and_network_checked",
   "equipment_and_availability_checked","price_and_rebates_checked","owner_attested_review"]){
   assert.match(page,new RegExp('name="'+field+'"'));
 }
 assert.match(page,/Do not tick items that have not genuinely been checked/);
 assert.match(ui,/classAReviewForm\.addEventListener\("submit"/);
 assert.match(ui,/matchingQualifiedProposalReview\(lifecycleRecords/);
 assert.match(ui,/lifecycleCanPrepare && Boolean\(versionDraft\)/);
 assert.match(ui,/if \(!lifecycleCanPrepare \|\| !matchingDraft\)/);
 assert.doesNotMatch(ui,/approval\.owner_attested_class_a_review_recorded_at !== qualifiedReview\.recorded_at/);
 assert.match(ui,/classAReviewForm\.reset\(\)/);
 assert.match(ui,/owner attestation only; no independent Class A API verification/);
});
