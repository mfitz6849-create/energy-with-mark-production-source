import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {makeAssessmentManifestContract,checkAssessmentReturnManifest,DECISION_ANSWER_KEYS,REPORT_SECTIONS}
  from "../../crm/assessment-return-preflight.mjs";
import {validateReturnedAssessmentManifest} from "../../functions/assessment-report-quality.mjs";
import {buildAssessmentChatGptPrompt} from "../../crm/assessment-chatgpt-bridge.mjs";

const handoff={
  schema:"ewm-chatgpt-assessment-draft-handoff/v1",
  handoff_id:"12345678-1234-4123-8123-123456789012",
  integrity:{algorithm:"SHA-256",sha256:"a".repeat(64)}
};
const makeCompleted=()=>{
  const template=makeAssessmentManifestContract(handoff);
  template.decision_answers=Object.fromEntries(DECISION_ANSWER_KEYS.map(k=>[k,
    "Preliminary only: a current energy bill and local site details still need checking."]));
  template.scenario_comparison=[
    {kind:"no_change",label:"Current arrangements",outcome_summary:"No change: current usage and tariffs require source bill confirmation."},
    {kind:"solar",label:"Solar option subject to a site check",outcome_summary:"Potential savings are unknown until verified bill facts and site checks are completed."}
  ];
  template.proposal_readiness.customer_note="Please provide complete bills and only safe photographs from the ground. Installation checks are done by qualified people.";
  return template;
};

test("exact return template uses current handoff identity and all ten decisions and six report sections",()=>{
  const template=makeAssessmentManifestContract(handoff);
  assert.equal(template.schema,"ewm-chatgpt-assessment-manifest/v1");
  assert.equal(template.handoff_id,handoff.handoff_id);
  assert.equal(template.handoff_sha256,handoff.integrity.sha256);
  assert.deepEqual(Object.keys(template.decision_answers),[...DECISION_ANSWER_KEYS]);
  assert.deepEqual(template.report_sections,[...REPORT_SECTIONS]);
  assert.equal(template.scenario_comparison.length,2);
  assert.equal(validateReturnedAssessmentManifest(template).reason,"uncompleted_assessment_template");
  assert.equal(checkAssessmentReturnManifest(template).ok,false);
});
test("completed, clearly qualified report passes both the owner preflight and authoritative API quality gate",()=>{
  const ready=makeCompleted();
  assert.equal(checkAssessmentReturnManifest(ready,handoff).ok,true);
  assert.equal(validateReturnedAssessmentManifest(ready).ok,true);
});
test("missing decisions, incomplete proposals and unverified copied templates provide actionable early failures",()=>{
  const cases=[
    [t=>{t.decision_answers.annual_savings="";return t;},"annual savings"],
    [t=>{t.scenario_comparison=[];return t;},"no-change"],
    [t=>{t.report_sections=[];return t;},"six required"],
    [t=>{t.proposal_readiness.requested_evidence.push({key:"roof_photo",title:"Climb roof",why_needed:"Get a roof photo",safe_method:"photo_from_ground"});return t;},"unsafe"],
    [t=>{t.proposal_readiness.customer_note="[REPLACE: describe safe checks]";return t;},"[REPLACE:]"],
    [t=>{t.handoff_sha256="b".repeat(64);return t;},"different"]
  ];
  for(const [change,fragment] of cases){
    const result=checkAssessmentReturnManifest(change(makeCompleted()),handoff);
    assert.equal(result.ok,false,fragment);
    assert.ok(result.message.toLowerCase().includes(fragment.toLowerCase()),result.message);
  }
});
test("server independently rejects templated and unsafe proposals even when owner browser checks are bypassed",()=>{
 const templated=makeCompleted();
 templated.decision_answers.annual_savings="[REPLACE: include savings]";
 assert.equal(validateReturnedAssessmentManifest(templated).reason,"uncompleted_assessment_template");
 const unsafe=makeCompleted();
 unsafe.proposal_readiness.requested_evidence.push({key:"roof_photo",title:"Climb roof",why_needed:"Get a roof photo",safe_method:"photo_from_ground"});
 assert.equal(validateReturnedAssessmentManifest(unsafe).reason,"proposal_evidence_request_invalid");
});
test("prepared prompt embeds complete JSON schema rather than asking the owner to invent it",()=>{
 const prompt=buildAssessmentChatGptPrompt(handoff);
 assert.match(prompt,/BEGIN_EWM_RETURN_MANIFEST_JSON_EXAMPLE/);
 assert.match(prompt,/END_EWM_RETURN_MANIFEST_JSON_EXAMPLE/);
 assert.ok(prompt.includes('"handoff_sha256": "'+"a".repeat(64)+'"'));
 assert.match(prompt,/"proposal_readiness":/);
 assert.match(prompt,/No customer messages are to be sent by ChatGPT/);
});
test("existing fictional report contract remains valid",async()=>{
 const saved=JSON.parse(await readFile(new URL("../../crm/fixtures/stage3c-fictional-manifest.json",import.meta.url),"utf8"));
 assert.equal(checkAssessmentReturnManifest(saved).ok,true);
 assert.equal(validateReturnedAssessmentManifest(saved).ok,true);
});
test("Owner report receipt requires exact local PDF hash, owner review and no contact",async()=>{
 const {storedAssessmentReceiptConfirmed:verify}=await import("../../crm/assessment-return-preflight.mjs");
 const id="10000000-0000-4000-8000-000000000001",sha="a".repeat(64);
 const valid={ok:true,customer_contacted:false,report:{id,sha256:sha,status:"owner_review"}};
 assert.equal(verify(201,valid,sha),true);
 for(const body of [null,{}, {...valid,ok:false},{...valid,customer_contacted:true},{...valid,report:{...valid.report,id:"wrong"}},{...valid,report:{...valid.report,sha256:"b".repeat(64)}},{...valid,report:{...valid.report,status:"approved"}}])assert.equal(verify(201,body,sha),false);
 assert.equal(verify(200,valid,sha),false);assert.equal(verify(201,valid,null),false);
});
test("Owner approval receipt must identify the exact report and queued delivery without contact",async()=>{
 const {queuedAssessmentReceiptConfirmed:verify}=await import("../../crm/assessment-return-preflight.mjs");
 const id="10000000-0000-4000-8000-000000000001",other="10000000-0000-4000-8000-000000000002";
 const valid={ok:true,status:"queued",request_id:"assessment:"+id+":"+"b".repeat(32),not_before:"2026-12-07T12:00:00Z",customer_contacted:false};
 assert.equal(verify(201,valid,id),true);
 for(const body of [null,{}, {...valid,ok:false},{...valid,customer_contacted:true},{...valid,status:"sent_confirmed"},{...valid,request_id:"assessment:"+other+":"+"b".repeat(32)},{...valid,not_before:"invalid"}])assert.equal(verify(201,body,id),false);
 assert.equal(verify(200,valid,id),false);assert.equal(verify(201,valid,other),false);
});
