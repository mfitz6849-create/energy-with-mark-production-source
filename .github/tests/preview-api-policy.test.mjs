import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { isFictionalPreviewEnquiry, previewApiAccess } from "../../functions/preview-api-policy.mjs";

const fake = {
  submission_id: "03b187fb-c6ba-4c6b-9178-c15e393a8789",
  name: "EWM FICTIONAL TEST CUSTOMER", email: "ewm-fictional-sample001@example.invalid",
  interest: "Free personal energy assessment", contact_preference: "email",
  message: "FICTIONAL PREVIEW TEST - NO CONTACT", consent: "yes",
  marketing_consent: "no", assessment_ai_handoff_consent: "no", website: "",
};
const request = (method, path, body) => new Request("https://integration-one-system-20261.energy-with-mark-business.pages.dev" + path, {
  method, ...(body ? { headers: {"content-type":"application/json"}, body: JSON.stringify(body) } : {}),
});
test("Preview allows only selected local read-only diagnostics", async () => {
  for (const path of ["/api/health","/api/crm/enquiries","/api/crm/today-summary","/api/crm/owner-availability"]) {
    assert.equal((await previewApiAccess(request("GET",path),{})).allowed,true);
  }
  for (const path of ["/api/crm/communications/connect","/api/crm/communications/messages","/api/crm/calendar/events","/api/crm/calendar/connect","/api/crm/proposal-lifecycle"]) {
    assert.equal((await previewApiAccess(request("GET",path),{})).allowed,false);
  }
});
test("Preview permits calculations, never external actions or CRM writes by default", async () => {
  assert.equal((await previewApiAccess(request("POST","/api/detailed-estimate",{}),{})).allowed,true);
  assert.equal((await previewApiAccess(request("POST","/api/solar-estimate",{}),{})).allowed,true);
  for (const path of ["/api/crm/enquiries","/api/crm/communications/send","/api/crm/communications/sync",
    "/api/crm/assessment-approve","/api/crm/proposal-lifecycle","/api/crm/calendar/connect","/api/enquiry-status"]) {
    assert.equal((await previewApiAccess(request("POST",path,{}),{EWM_PREVIEW_FICTIONAL_INTAKE:"enabled"})).allowed,false);
  }
});
test("Preview permits only restricted owner Access login redirects, never a bypass", async () => {
  for (const path of [
    "/api/crm/owner-session",
    "/api/crm/owner-session?return=%2Fcrm%2F",
    "/api/crm/owner-session?return=%2Fcrm%2Fpreview-report-test",
    "/api/crm/owner-session?return=%2Fcrm%2Fpreview-assessment-test",
  ]) {
    assert.deepEqual(await previewApiAccess(request("GET",path),{}),
      {allowed:true,mode:"owner_access_login_redirect"});
  }
  for (const path of [
    "/api/crm/owner-session?return=https%3A%2F%2Fevil.example",
    "/api/crm/owner-session?return=%2Fapi%2Fcrm%2Fenquiries",
    "/api/crm/owner-session?return=%2Fcrm%2Fpreview-report-test&second=1",
  ]) assert.equal((await previewApiAccess(request("GET",path),{})).allowed,false);
  assert.equal((await previewApiAccess(request("POST","/api/crm/owner-session",{}),{})).allowed,false);
  const ownerSession=await readFile(new URL("../../functions/api/crm/owner-session.ts",import.meta.url),"utf8");
  assert.match(ownerSession,/await requireOwner\(request, env\)/);
  assert.match(ownerSession,/ownerReturnPath/);
});

test("fictional intake requires explicit opt-in plus reserved synthetic identity", async () => {
  assert.equal(isFictionalPreviewEnquiry(fake),true);
  assert.equal((await previewApiAccess(request("POST","/api/enquiries",fake),{})).allowed,false);
  const env={EWM_PREVIEW_FICTIONAL_INTAKE:"enabled"};
  assert.equal((await previewApiAccess(request("POST","/api/enquiries",fake),env)).allowed,true);
  assert.equal(isFictionalPreviewEnquiry({...fake,email:"unauthorised-fixture-1@example.org"}),false);
  assert.equal(isFictionalPreviewEnquiry({...fake,phone:"0400000000"}),false);
  assert.equal(isFictionalPreviewEnquiry({...fake,marketing_consent:true}),false);
  assert.equal(isFictionalPreviewEnquiry({...fake,message:"Customer's real bill"}),false);
  assert.equal(isFictionalPreviewEnquiry({...fake,property_address:"1 Example St"}),false);
  assert.equal(isFictionalPreviewEnquiry({...fake,calculator_snapshot:{}}),false);
});
test("Preview middleware denies unreviewed API actions even after the DB becomes ready", async () => {
  const src = await readFile(new URL("../../functions/api/_middleware.js", import.meta.url),"utf8");
  assert.match(src,/readPreviewReadiness\(env\)/);
  assert.match(src,/previewApiAccess\(request, env\)/);
  assert.ok(src.indexOf("readPreviewReadiness(env)") < src.indexOf("previewApiAccess(request, env)"));
  assert.match(src,/status: 423/);
  assert.match(src,/preview_action_not_authorized/);
});


test("Stage 2 synthetic-only read routes require Preview flag and exact fake enquiry identity", async () => {
  const fictionalId = "f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9";
  const allowedRecord = {
    name: "EWM FICTIONAL TEST ACCEPTANCE 28OCT",
    email: "ewm-fictional-acceptance-20261028@example.invalid",
    phone: null, marketing_consent: 0,
    message: "FICTIONAL PREVIEW TEST - NO CONTACT\nProperty sector: farm_rural",
  };
  function previewEnv(row = allowedRecord, flag = "enabled") {
    const sql = [];
    return { EWM_PREVIEW_STAGE2_READS: flag, sql,
      DB: { prepare(statement) {
        sql.push(statement);
        assert.match(statement,/SELECT name,email,phone,message,marketing_consent FROM enquiries WHERE id=\?/);
        return { bind(id) {
          assert.equal(id,fictionalId);
          return { first: async () => row };
        } };
      } },
    };
  }
  const targets = [
    "/api/crm/assessment-brief?enquiry=" + fictionalId,
    "/api/crm/assessment-report?enquiry_id=" + fictionalId,
    "/api/crm/proposal-readiness?enquiry=" + fictionalId,
    "/api/crm/proposal-lifecycle?enquiry=" + fictionalId,
  ];
  for (const target of targets) {
    const enabled = previewEnv();
    assert.deepEqual(await previewApiAccess(request("GET",target),enabled),
      { allowed:true, mode:"synthetic_stage2_read" });
    assert.equal(enabled.sql.length,1);
    const disabled = previewEnv(allowedRecord,"disabled");
    assert.equal((await previewApiAccess(request("GET",target),disabled)).allowed,false);
    assert.equal(disabled.sql.length,0);
    assert.equal((await previewApiAccess(request("GET",target),previewEnv({...allowedRecord,email:"unauthorised-fixture-2@example.org"}))).allowed,false);
    assert.equal((await previewApiAccess(request("POST",target,{}),previewEnv())).allowed,false);
  }
  assert.equal((await previewApiAccess(request("GET",targets[0]+"&handoff=chatgpt"),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(request("GET","/api/crm/assessment-report?id="+fictionalId),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(request("GET",targets[0].replace(fictionalId,"00000000-0000-0000-0000-000000000000")),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(request("GET",targets[0]),previewEnv({...allowedRecord,marketing_consent:1}))).allowed,false);
  assert.equal((await previewApiAccess(request("GET",targets[0]),previewEnv({...allowedRecord,message:"Contact the customer"}))).allowed,false);
});

test("Stage 3A permits only one reserved fictional internal follow-up PATCH and no external actions", async () => {
  const id = "f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9";
  const url = "https://integration-one-system-20261.energy-with-mark-business.pages.dev/api/crm/enquiries";
  const origin = new URL(url).origin;
  const record = { name: "EWM FICTIONAL TEST ACCEPTANCE 28OCT",
    email: "ewm-fictional-acceptance-20261028@example.invalid",
    phone: null, marketing_consent: 0,
    message: "FICTIONAL PREVIEW TEST - NO CONTACT\nProperty sector: farm_rural" };
  const payload = {
    enquiry_id: id,
    next_action: "EWM FICTIONAL TEST - INTERNAL FOLLOW UP",
    next_action_at: "2026-11-02T05:00:00Z",
    owner_note: "FICTIONAL PREVIEW TEST - INTERNAL FOLLOW-UP ONLY",
  };
  const previewEnv = (flag = "enabled", row = record) => ({
    EWM_PREVIEW_STAGE3_INTERNAL_FOLLOWUP: flag,
    DB: { prepare(sql) {
      assert.match(sql,/SELECT name,email,phone,message,marketing_consent FROM enquiries/);
      return { bind(enquiryId) {
        assert.equal(enquiryId,id);
        return { first: async()=>row };
      } };
    } },
  });
  const patch = (body = payload, options = {}) => new Request(url, {
    method:"PATCH",
    headers:{ origin: options.origin ?? origin, "content-type":"application/json" },
    body:JSON.stringify(body)
  });
  assert.deepEqual(await previewApiAccess(patch(),previewEnv()),
    { allowed:true, mode:"synthetic_stage3_followup" });
  assert.equal((await previewApiAccess(patch(),previewEnv("disabled"))).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,enquiry_id:"98e40050-b473-4e1e-9046-99f63a1763d4"}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,do_not_contact:false}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,customer_progress:"proposal"}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,complete_action:true}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,owner_note:"Call the real customer"}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,next_action:"Call customer"}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch({...payload,next_action_at:"not-a-date"}),previewEnv())).allowed,false);
  for (const due of ["2026-02-30T05:00:00Z", "2026-11-02T24:00:00Z"]) {
    assert.equal((await previewApiAccess(patch({...payload,next_action_at:due}),previewEnv())).allowed,false);
  }
  assert.equal((await previewApiAccess(patch(payload,{origin:"https://evil.example"}),previewEnv())).allowed,false);
  assert.equal((await previewApiAccess(patch(payload),previewEnv("enabled",{...record,email:"person@example.com"}))).allowed,false);
  for (const path of ["/api/crm/assessment-report","/api/crm/assessment-review",
    "/api/crm/assessment-approve","/api/crm/proposal-lifecycle",
    "/api/crm/communications/send","/api/crm/calendar/events","/api/crm/owner-availability"]) {
    assert.equal((await previewApiAccess(new Request(origin+path, {
      method:"POST", headers:{"origin":origin,"content-type":"application/json"},
      body:JSON.stringify(payload)
    }),previewEnv())).allowed,false);
  }
});
