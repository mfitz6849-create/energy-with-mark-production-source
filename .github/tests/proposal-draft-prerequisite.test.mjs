import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {matchingOwnerAttestedOpenSolarDraft} from "../../crm/proposals/proposal-draft-prerequisite.mjs";

const now=Date.now();
const assessment={request_id:"assessment-current",report_sha256:"b".repeat(64),sent_at:new Date(now-3_600_000).toISOString()};
const draft={
  workflow:"proposal_lifecycle/v1",action:"draft_saved",
  opensolar_project_id:"OS-FICTIONAL-NO-PROVIDER-CALL",proposal_version:"v2",
  snapshot_fingerprint:"a".repeat(64),
  owner_verified_draft:true,owner_attestation_recorded:true,
  provider_api_verified:false,owner_authorized_delivery:false,customer_message_sent:false,
  source_reference:"Owner personally inspected OpenSolar saved-draft screen",
  assessment_request_id:assessment.request_id,assessment_report_sha256:assessment.report_sha256,
  saved_at:new Date(now-60_000).toISOString(),recorded_at:new Date(now-30_000).toISOString(),
};
const opts={opensolarProjectId:draft.opensolar_project_id,proposalVersion:draft.proposal_version,currentAssessment:assessment,nowMs:now};
const matches=(history,options=opts)=>matchingOwnerAttestedOpenSolarDraft(history,options);

test("current exact project/version and assessment-linked owner-attested saved draft qualifies for owner approval preparation",()=>{
  assert.deepEqual(matches([draft]),draft);
  assert.deepEqual(matches([{action:"sent_confirmed"},draft]),draft);
  assert.equal(matches([]),null);
  assert.equal(matches(null),null);
});
test("no other project, version, assessment, timestamp or invented owner draft can qualify",()=>{
  for(const changes of [
    {action:"ready_to_send"},{opensolar_project_id:"another-project"},{proposal_version:"v1"},
    {owner_verified_draft:false},{owner_attestation_recorded:false},
    {customer_message_sent:true},{owner_authorized_delivery:true},
    {source_reference:"guess"},{snapshot_fingerprint:"not-hash"},
    {assessment_request_id:"old-assessment"},{assessment_report_sha256:"c".repeat(64)},
    {recorded_at:"invalid"},{saved_at:"invalid"},
    {recorded_at:new Date(now+10*60_000).toISOString()},
    {saved_at:new Date(now+10*60_000).toISOString()},
  ]){
    assert.equal(matches([{...draft,...changes}]),null,JSON.stringify(changes));
  }
  for(const changed of [{opensolarProjectId:"another"},{proposalVersion:"v999"},
    {currentAssessment:null},
    {currentAssessment:{...assessment,report_sha256:"c".repeat(64)}},
    {currentAssessment:{...assessment,request_id:"old"}},
  ]){
    assert.equal(matches([draft],{...opts,...changed}),null,JSON.stringify(changed));
  }
});
test("one shared source enforces matching OpenSolar draft on direct ready-to-send endpoint and editable owner UI",async()=>{
 const [route,policy,ui,html]=await Promise.all([
  readFile(new URL("../../functions/api/crm/proposal-lifecycle.ts",import.meta.url),"utf8"),
  readFile(new URL("../../functions/api/crm/proposal-lifecycle-policy.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm/proposals/proposals.js",import.meta.url),"utf8"),
  readFile(new URL("../../crm/proposals/index.html",import.meta.url),"utf8")
 ]);
 assert.match(policy,/export \{ matchingOwnerAttestedOpenSolarDraft \} from "\.\.\/\.\.\/\.\.\/crm\/proposals\/proposal-draft-prerequisite\.mjs"/);
 const start=route.indexOf('if (parsed.value.action === "ready_to_send")');
 const guard=route.indexOf("const savedDraft = matchingOwnerAttestedOpenSolarDraft(history,",start);
 const insert=route.indexOf("const documentInsert = env.DB.prepare(",start);
 assert.ok(start>=0 && guard>start && guard<insert,"No PDF or owner approval audit before exact-draft gate");
 assert.match(route,/if \(!savedDraft\) return json\(\{ error: .* \}, 409\)/);
 assert.match(route,/assessment_request_id: state\.currentAssessment\?\.request_id/);
 assert.match(route,/owner_attested_draft_provider_verified: false/);
 const confirmation=route.indexOf("const confirmedDraft = matchingOwnerAttestedOpenSolarDraft(history,");
 const sentEvent=route.indexOf("const sentEventId = await proposalSentEventId(");
 assert.ok(confirmation>insert && sentEvent>confirmation, "Even legacy ready approvals must have a saved-draft lineage before Sent confirmation");
 assert.match(route,/if \(!confirmedDraft\) return json\(\{ error: .* \}, 409\)/);
 assert.match(ui,/Do not surface legacy owner-ready records that bypassed the saved-draft/);
 assert.match(ui,/currentAssessment: currentState\?\.current_assessment/);
 assert.match(ui,/const versionDraft = form === versionForm \? matchingOwnerAttestedOpenSolarDraft/);
 assert.match(ui,/lifecycleCanPrepare && Boolean\(versionDraft\)/);
 assert.match(ui,/First record and verify the matching saved OpenSolar draft/);
 assert.match(html,/id="opensolar-draft-form"/);
 assert.match(html,/id="proposal-version-form"/);
});
