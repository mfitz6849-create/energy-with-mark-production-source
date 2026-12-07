import test from "node:test";
import assert from "node:assert/strict";
import { previewApiAccess, isSyntheticAssessmentPreviewIntake } from "../../functions/preview-api-policy.mjs";

const origin = "https://integration-one-system-20261.energy-with-mark-business.pages.dev";
const id = "6ea70b37-d96a-4e8a-95bc-6b84322fd32e";
const fixture = Object.freeze({
  submission_id: id, name: "EWM FICTIONAL TEST ASSESSMENT",
  email: "ewm-fictional-assessment-stage3b@example.invalid",
  interest: "Free personal energy assessment",
  property_type: "farm", property_name: "EWM TEST SITE ASSESSMENT",
  message: "FICTIONAL PREVIEW TEST - NO CONTACT",
  contact_preference: "email", marketing_consent: "no",
  assessment_ai_handoff_consent: "yes", consent: "yes", website: "",
});
const intake = (body = fixture, requestOrigin = origin) => new Request(origin + "/api/enquiries", {
  method:"POST",headers:{"content-type":"application/json",origin:requestOrigin},
  body:JSON.stringify(body)
});
const consentEvent = JSON.stringify({
  allowed:true, scope:"assessment_draft_brief_for_chatgpt",
  consent_text_version:"assessment-chatgpt-handoff-v1",
  recorded_at:"2026-10-28T03:20:00.000Z",
});
const fakeRow = {
  name:fixture.name,email:fixture.email,phone:null,marketing_consent:0,
  interest:fixture.interest,message:fixture.message,
};
function makeEnv({ flag="enabled", row=fakeRow, event=consentEvent } = {}) {
  const calls=[];
  return { EWM_PREVIEW_STAGE3B_ASSESSMENT:flag,calls,
    DB:{ prepare(sql) {
      calls.push(sql);
      return {bind(enquiryId) {
        assert.equal(enquiryId,id);
        if(sql.includes("FROM enquiries"))return {first:async()=>row};
        if(sql.includes("FROM activity_events"))return {first:async()=>({details_json:event})};
        throw Error("Unexpected SQL");
      }};
    }}
  };
}
const handoff = (query="enquiry="+id+"&handoff=chatgpt")=>
  new Request(origin + "/api/crm/assessment-brief?" + query);

test("Stage 3B accepts only exact synthetic new assessment intake and records only synthetic opt-in",async()=>{
  assert.equal(isSyntheticAssessmentPreviewIntake(fixture),true);
  assert.deepEqual(await previewApiAccess(intake(),makeEnv()),{allowed:true,mode:"synthetic_stage3b_intake"});
  assert.equal((await previewApiAccess(intake(),makeEnv({flag:"disabled"}))).allowed,false);
  for(const bad of [
    {...fixture,email:"mark@energywithmark.com.au"},
    {...fixture,submission_id:"4ea05bb5-8083-4ddb-a311-89b73f8d727c"},
    {...fixture,phone:"0400000000"},
    {...fixture,property_address:"1 Test St"},
    {...fixture,marketing_consent:"yes"},
    {...fixture,assessment_ai_handoff_consent:"no"},
    {...fixture,message:"Please contact customer"},
    {...fixture,name:"EWM FICTIONAL TEST ACCEPTANCE 28OCT"},
  ]){
    assert.equal((await previewApiAccess(intake(bad),makeEnv())).allowed,false);
  }
  assert.equal((await previewApiAccess(intake(fixture,"https://bad.example"),makeEnv())).allowed,false);
});

test("Stage 3B handoff verifies fake record and actual latest synthetic opt-in evidence",async()=>{
  const ok=makeEnv();
  assert.deepEqual(await previewApiAccess(handoff(),ok),{allowed:true,mode:"synthetic_stage3b_handoff"});
  assert.equal(ok.calls.length,2);
  for(const invalid of [
    makeEnv({flag:"disabled"}),
    makeEnv({row:{...fakeRow,email:"unauthorised-fixture-1@example.org"}}),
    makeEnv({event:JSON.stringify({...JSON.parse(consentEvent),allowed:false})}),
    makeEnv({event:"not-json"}),
  ]){
    assert.equal((await previewApiAccess(handoff(),invalid)).allowed,false);
  }
  for(const url of [
    "enquiry="+id,
    "enquiry="+id+"&handoff=chatgpt&extra=1",
    "enquiry="+id+"&enquiry="+id+"&handoff=chatgpt",
    "enquiry="+id+"&handoff=other",
    "enquiry=f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9&handoff=chatgpt",
  ]){
    assert.equal((await previewApiAccess(handoff(url),makeEnv())).allowed,false);
  }
});

test("Stage 3B does not unlock report upload/approval, proposal mutations or provider routes",async()=>{
  for(const path of [
    "/api/crm/assessment-report","/api/crm/assessment-review","/api/crm/assessment-approve",
    "/api/crm/proposal-readiness","/api/crm/proposal-lifecycle",
    "/api/crm/communications/send","/api/crm/calendar/events",
    "/api/crm/owner-availability","/api/crm/enquiries"
  ]){
    const response=await previewApiAccess(new Request(origin+path,{
      method:"POST",headers:{"content-type":"application/json",origin},
      body:JSON.stringify(fixture)
    }),makeEnv());
    assert.equal(response.allowed,false, path);
  }
});
