import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {uniqueRecordedProposalContext} from "../../crm/proposals/exact-project-prefill.mjs";
import {buildProjectGuide} from "../../crm/proposals/project-guide-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const html=read("../../crm/proposals/index.html");
const guide=read("../../crm/proposals/owner-project-guide.mjs");
const workspace=read("../../crm/proposals/proposals.js");
const css=read("../../crm/proposals/owner-project-guide.css");
const sha="a".repeat(64);
const assessment={request_id:"req-1",report_sha256:sha};
function draft(id="project-1",version="v1"){
 const at=new Date(Date.now()-90_000).toISOString();
 return {action:"draft_saved",opensolar_project_id:id,proposal_version:version,
  assessment_request_id:assessment.request_id,assessment_report_sha256:assessment.report_sha256,
  owner_verified_draft:true,owner_attestation_recorded:true,customer_message_sent:false,
  owner_authorized_delivery:false,snapshot_fingerprint:"b".repeat(64),
  source_reference:"Owner OpenSolar saved draft evidence",recorded_at:at,saved_at:at};
}
test("one next action is prominent; version selector, refresh and source forms remain available",()=>{
 assert.match(html,/What happens next\?/);
 assert.match(html,/id="proposal-source-details"/);
 assert.match(html,/id="project-guide-options"/);
 assert.match(html,/id="proposal-workspace-tools"/);
 assert.ok(html.indexOf('id="owner-project-guide"')<html.indexOf('id="proposal-workspace-tools"'));
 for(const id of ["proposal-check","project-guide-version","project-guide-refresh",
  "proposal-direction-form","proposal-version-form","proposal-delivery-form",
  "class-a-review-form","project-milestone-form"]){
  assert.match(html,new RegExp('id="'+id+'"'));
 }
 assert.match(guide,/project-guide-next-button/);
 assert.match(guide,/See supporting facts, steps and checks/);
 assert.match(guide,/showTool\(advice.anchor\)/);
 assert.match(guide,/project-guide-evidence/);
 assert.match(css,/min-height:52px/);
 assert.match(html,/proposals\.js\?v=20261031-one-action1/);
});
test("one unique matching draft offers exact identifiers, not invented Class A approval",()=>{
 const d=draft();
 const one=uniqueRecordedProposalContext([d],assessment);
 assert.deepEqual(one,{opensolar_project_id:"project-1",proposal_version:"v1",
  qualified_review_recorded:false});
 assert.equal(uniqueRecordedProposalContext([d,draft("project-2","v2")],assessment),null);
 assert.equal(uniqueRecordedProposalContext([d],{request_id:"other",report_sha256:sha}),null);
 assert.equal(uniqueRecordedProposalContext([{...d,owner_verified_draft:false}],assessment),null);
 assert.equal(uniqueRecordedProposalContext([d],null),null);
 assert.match(workspace,/uniqueRecordedProposalContext\(lifecycleRecords,currentState\?\.current_assessment\)/);
 assert.match(workspace,/known\.qualified_review_recorded/);
 assert.match(workspace,/!classA\.value\.trim\(\)/);
 assert.match(workspace,/!final\.value\.trim\(\)/);
});
test("customer and safety gates are preserved",()=>{
 for(const marker of ["proposal-readiness?enquiry=","proposal-lifecycle?enquiry=",
  "project-milestones?enquiry_id=","contact_permitted===undefined"]){
  assert.ok(guide.includes(marker),marker);
 }
 assert.match(guide,/source=null;advice=null;guide.hidden=true/);
 assert.match(workspace,/matchingQualifiedProposalReview/);
 assert.match(workspace,/matchingOwnerAttestedOpenSolarDraft/);
 assert.match(workspace,/owner_authorized_delivery/);
 assert.match(workspace,/isIsolatedPagesPreviewHost/);
 assert.doesNotMatch(guide,/sendEmail\(|publishPost\(|createScheduledPost/);
});
test("project guide still refuses an invalid or unavailable source",()=>{
 const res=buildProjectGuide(null,null,null);
 assert.equal(res.verified,false);
 assert.match(res.reason,/required owner record/);
});
