import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {buildProjectGuide} from "../../crm/proposals/project-guide-policy.mjs";
import {actionByStage,projectMilestoneFields} from "../../crm/work/specialist-work.mjs";
const source=new URL("../../crm/work/specialist-work.mjs",import.meta.url);
const job=new URL("../../crm/work/work.mjs",import.meta.url);
const prospect=new URL("../../functions/api/crm/guided-prospect.ts",import.meta.url);
test("specialist actions stay on the one-job page across the remaining workflow sections",async()=>{
 const [s,ui]=await Promise.all([readFile(source,"utf8"),readFile(job,"utf8")]);
 for(const endpoint of [
  "/api/crm/proposal-readiness","/api/crm/proposal-evidence","/api/crm/proposal-package",
  "/api/crm/proposal-lifecycle","/api/crm/project-milestones",
  "/api/crm/guided-prospect","/api/crm/acquisition-workspace"
 ])assert.ok(s.includes(endpoint),endpoint);
 for(const token of ["renderProspectJob","renderProjectJob","renderSpecialistChooser"])
  assert.match(s,new RegExp(token));
 assert.match(ui,/renderSpecialistChooser\(number/);
 assert.match(ui,/renderProjectJob\(/);
 assert.match(ui,/renderProspectJob\(/);
 assert.match(ui,/if\(sectionId&&!jobId\)/);
});
test("source-backed project status never assumes customer acceptance, payment or completion",()=>{
 const result=buildProjectGuide({enquiry_id:"test",evidence:[],current_assessment:null,
  readiness:{status:"needs_photos_or_evidence"}},
 {lifecycle:[],contact_permitted:false},{milestones:[],bill_storage_consent:false});
 assert.equal(result.verified,true);
 assert.equal(result.stage,"hold");
 assert.equal(result.progress.find(x=>x.key==="installation").confirmed,false);
 assert.equal(result.progress.find(x=>x.key==="aftercare").confirmed,false);
 assert.equal(result.evidence.final_customer_payment_recorded,false);
});
test("sending, commission, accepted proposals and installations require explicit evidence",async()=>{
 const s=await readFile(source,"utf8");
 assert.match(s,/owner_acknowledges_possible_automatic_send:true/);
 assert.match(s,/copy_bundle_sha256|body_sha256/);
 assert.match(s,/owner_authorized_delivery:true/);
 assert.match(s,/owner_verified_pdf_match:true/);
 assert.match(s,/owner_confirmed:true/);
 assert.match(s,/qualified_reviewer_name/);
 assert.match(s,/technical_design_checked:true/);
 assert.match(s,/pdf_sha256:hash/);
 assert.match(s,/commission_payment_reconciled/);
 assert.match(s,/installation_outcome_confirmed/);
 assert.match(s,/exact.*source|source.*evidence/i);
 assert.doesNotMatch(s,/localStorage|sessionStorage|innerHTML/);
});
test("exact-prospect read is authenticated and read-only with suppression and prior-attempt checking",async()=>{
 const s=await readFile(prospect,"utf8");
 assert.match(s,/isOwnerApplicationHost/);
 assert.match(s,/requireOwner/);
 assert.match(s,/WHERE id=\? LIMIT 1/);
 assert.match(s,/acquisition_outreach_deliveries/);
 assert.match(s,/do_not_contact/);
 assert.match(s,/unsubscribed/);
 assert.match(s,/approval_pending/);
 assert.doesNotMatch(s,/onRequestPost|\.run\(\)/);
});
test("the UI never auto-submits proposals, outreach, payments or publishing during load",async()=>{
 const s=await readFile(source,"utf8");
 const ui=await readFile(job,"utf8");
 assert.match(s,/e\.preventDefault\(\)/);
 assert.match(s,/addEventListener\("submit"/);
 assert.match(s,/addEventListener\("click"/);
 assert.match(s,/The write was accepted, but the matching saved record could not yet be verified/);
 assert.match(ui,/The exact saved result could not be verified/);
 assert.doesNotMatch(s,/sendBeacon|setInterval|queueMicrotask\(.*POST/);
});

test("finance and project stages select the one correct backed milestone",()=>{
 const project={opensolar_project_id:"EXACT",proposal_version:"V1"};
 for(const [stage,expected] of [
  ["confirmation","class_a_project_confirmed"],
  ["sharing","customer_handover_share_authorized_recorded"],
  ["handover","installer_handover_filed"],
  ["installation_date","installation_date_recorded"],
  ["installation","installation_outcome_confirmed"],
  ["commission","commission_payment_reconciled"],
  ["care","aftercare_owner_review_task_recorded"],
  ["decision","customer_acceptance_recorded"]
 ]){
  assert.equal(actionByStage({stage,versions:[project]}, {milestones:[]}),expected,stage);
 }
 assert.equal(actionByStage({stage:"payment",versions:[project]}, {milestones:[]}),"final_payment_request_recorded");
 assert.equal(actionByStage({stage:"payment",versions:[project]}, {milestones:[
  {opensolar_project_id:"EXACT",proposal_version:"V1",action:"final_payment_request_recorded",payment_request_status:"issued"}]}),"final_customer_payment_reconciled");
 assert.equal(actionByStage({stage:"hold",versions:[project]}, {milestones:[]}),null);
});
test("commission, installation and accepted project forms require real source evidence",()=>{
 const commission=projectMilestoneFields("commission_payment_reconciled");
 assert.ok(commission.evidence_reference);
 assert.ok(commission.commission_eligibility);
 assert.ok(commission.commission_status);
 const installation=projectMilestoneFields("installation_outcome_confirmed");
 assert.ok(installation.outcome);
 assert.ok(installation.payment_request_status);
 const acceptance=projectMilestoneFields("customer_acceptance_recorded");
 assert.ok(acceptance.acceptance_method);
 assert.ok(acceptance.accepted_option);
 assert.ok(projectMilestoneFields("installer_handover_filed").drive_folder_url);
});
