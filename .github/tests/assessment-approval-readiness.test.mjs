import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {assessmentApprovalReadinessChecks,isFictionalAssessmentReport} from "../../functions/assessment-approval-readiness.mjs";
const row={
  status:"owner_review",enquiry_status:"assessment_ready",opportunity_stage:"assessment_ready",
  email:"fictional@example.test",contact_consent:1,contact_preference:"email",
  do_not_contact:0,byte_size:180000
};
const checks={mailboxReady:true,customerRefused:false,reviewDecision:null,
  evidenceChanged:false,customerReplied:false,pdfIntegrity:true,manifestValid:true,fictional:false};

test("approval readiness is advisory but only all-current safety checks report ready",()=>{
  assert.deepEqual(assessmentApprovalReadinessChecks(row,checks),{ready:true,reasons:[]});
  assert.equal(assessmentApprovalReadinessChecks(row,{}).ready,false);
  for(const [name,value,expected] of [
    ["mailboxReady",false,"email service"],["customerRefused",true,"declined"],
    ["reviewDecision","hold","hold"],["reviewDecision","request_revision","new version"],
    ["evidenceChanged",true,"changed"],["customerReplied",true,"newer customer"],
    ["pdfIntegrity",false,"integrity"],["manifestValid",false,"manifest"],
    ["fictional",true,"Fictional"]
  ]) {
    const x=assessmentApprovalReadinessChecks(row,{...checks,[name]:value});
    assert.equal(x.ready,false,name);
    assert.match(x.reasons.join(" "),new RegExp(expected,"i"),name);
  }
});

test("closed, suppressed or unpermitted customers cannot reach ready approval",()=>{
  const conditions=[
    {enquiry_status:"closed"},{opportunity_stage:"declined"},{do_not_contact:1},
    {contact_consent:0},{contact_preference:"phone"},{email:"invalid"},
    {byte_size:700001},{byte_size:0},{status:"approved"}
  ];
  for(const partial of conditions){
    const x=assessmentApprovalReadinessChecks({...row,...partial},checks);
    assert.equal(x.ready,false,JSON.stringify(partial));
  }
});

test("fixed fictional Preview assessment is specifically blocked from external delivery",async()=>{
  const manifest=JSON.parse(await readFile(new URL("../../crm/fixtures/stage3c-fictional-manifest.json",import.meta.url),"utf8"));
  assert.equal(isFictionalAssessmentReport(manifest),true);
  assert.equal(isFictionalAssessmentReport({schema:"ewm-chatgpt-assessment-manifest/v1"}),false);
  const x=assessmentApprovalReadinessChecks(row,{...checks,fictional:isFictionalAssessmentReport(manifest)});
  assert.equal(x.ready,false);
  assert.match(x.reasons.join(" "),/must never be sent to customers/);
});

test("CRM owner approval stays disabled until read-only readiness passes; approval POST independently blocks fictitious reports",async()=>{
  const [ui,endpoint,approval,reportQuality]=await Promise.all([
    "crm.js","functions/api/crm/assessment-approval-readiness.ts",
    "functions/api/crm/assessment-approve.ts","functions/assessment-report-quality.mjs"
  ].map(p=>readFile(new URL("../../"+p,import.meta.url),"utf8")));
  assert.match(ui,/assessment-approval-readiness\?report_id=/);
  assert.match(ui,/queuedAssessmentReceiptConfirmed\(response\.status,result,report\.id\)/);
  assert.match(ui,/gate\.ready!==true/);
  assert.match(ui,/Needs attention before approval/);
  assert.match(ui,/button\.disabled=true/);
  assert.match(endpoint,/await requireOwner\(request,env\)/);
  assert.match(endpoint,/assessmentEvidenceChangedAfterReport\(env\.DB,row\.enquiry_id,row\.created_at\)/);
  assert.match(endpoint,/assessmentAiSharingDecision\(lastPermission\?\.details_json\)/);
  assert.match(endpoint,/validateReturnedAssessmentManifest\(manifest\)/);
  assert.match(endpoint,/customerReplied:Boolean\(reply\)/);
  assert.match(endpoint,/customer_contacted:false,approval_queued:false/);
  assert.match(approval,/isFictionalAssessmentReport\(returnedManifest\)/);
  assert.match(approval,/validateReturnedAssessmentManifest\(returnedManifest\)/);
  assert.match(approval,/Number\(r\.contact_consent\)!==1/);
  assert.match(approval,/assessmentEvidenceChangedAfterReport/);
  assert.match(approval,/assessmentReportApprovalBlock/);
  assert.match(reportQuality,/uncompleted_assessment_template/);
  assert.doesNotMatch(endpoint,/\.run\(\)|\.batch\(|fetch\(\s*["']https:/);
});
