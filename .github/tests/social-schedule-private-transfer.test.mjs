import test from "node:test";
import assert from "node:assert/strict";
import {createImmutableManifest,sha256} from "../../functions/social-content-policy.mjs";
import {checkSocialScheduleEnvelope,runSocialScheduleEvidenceIntake} from "../../workers/energy-with-mark-follow-up/src/social-schedule-evidence-intake.js";

const BID="3903db70-bdc7-4fc6-a681-8abc00000002";
const IID="3903db70-bdc7-4fc6-a681-8abc00000003";
const SOURCE="EWM_IMAGE_BAKERY_THREE_CHECKS_20261107_V1";
const NOW=new Date("2026-11-08T00:00:00.000Z");
const PUBLISH="2026-11-18T10:00:00+11:00";
async function fixture(){
 const original={item_id:IID,creative_id:"3903db70-bdc7-4fc6-a681-8abc00000001",
  revision:1,platform:"facebook",account_id:"1205946702606091",
  studio_source_id:SOURCE,asset_sha256:"a".repeat(64),text_sha256:"b".repeat(64),
  media_type:"image",title:"Bakery energy advice",body:"Before you buy, check when equipment uses energy.",
  publish_at:PUBLISH};
 const itemHash=await sha256(JSON.stringify(original));
 const made=await createImmutableManifest([{...original,item_sha256:itemHash}],BID);
 assert.equal(made.ok,true);
 const item=made.manifest.items[0];
 const v={schema:"ewm-social-schedule-receipt-v1",batch_id:BID,item_id:IID,
  item_sha256:item.item_sha256,action_key:item.action_key,platform:"facebook",
  provider:"metricool",provider_post_id:"413000111",
  provider_url:"https://app.metricool.com/planner/calendar?blogId=7085066&openWithPostUuid=123456",
  outcome:"scheduled",scheduled_at:PUBLISH,checked_at:"2026-11-08T00:00:00Z"};
 return {manifest:made.manifest,hash:made.manifest_sha256,v,item};
}
function mock(v,manifest,digest,{status="approved_pending_handoff",exists=false,sourceId=SOURCE}={}){
 const state={reason:null,objects:new Map(),writes:0};
 if(exists)state.objects.set("social/work-schedule-receipts/v1/"+v.action_key+".json",{
  customMetadata:{outcome:"scheduled",batch_id:BID,item_id:IID}});
 const env={
  DB:{prepare:()=>({
   all:async()=>({success:true,results:[{transfer_id:"t-test",source_id:sourceId,held_payload:JSON.stringify(v)}]}),
   bind:(...args)=>({
   all:async()=>({success:true,results:[{transfer_id:"t-test",source_id:sourceId,held_payload:JSON.stringify(v)}]}),
   first:async()=>({status,manifest_json:JSON.stringify(manifest),manifest_sha256:digest}),
   run:async()=>{state.reason=args[0];return {success:true};}
  })})},
  EWM_MEDIA:{
   head:async key=>state.objects.get(key)||null,
   put:async(key,body,opt)=>{state.writes++;state.objects.set(key,{customMetadata:opt.customMetadata,text:body});}
  }
 };
 return {env,state};
}
test("Strict schedule-report schema rejects unsafe provider domains, missing IDs and stale evidence",async()=>{
 const {v}=await fixture();
 assert.equal(checkSocialScheduleEnvelope(v,NOW).ok,true);
 assert.equal(checkSocialScheduleEnvelope({...v,provider_url:"https://evil.example/scheduled"},NOW).ok,false);
 assert.equal(checkSocialScheduleEnvelope({...v,provider_post_id:""},NOW).ok,false);
 assert.equal(checkSocialScheduleEnvelope({...v,checked_at:"2025-01-01T00:00:00Z"},NOW).ok,false);
 assert.equal(checkSocialScheduleEnvelope({...v,platform:"not-a-platform"},NOW).ok,false);
});
test("The Worker stores only a private unverified schedule report for one exactly approved item",async()=>{
 const {v,manifest,hash}=await fixture();
 const {env,state}=mock(v,manifest,hash);
 const r=await runSocialScheduleEvidenceIntake(env,NOW);
 assert.equal(r.stored,1,JSON.stringify(r));
 assert.equal(r.scheduled_by_worker,0);
 assert.equal(r.provider_verified_by_worker,0);
 assert.equal(state.reason,"schedule_receipt_stored_unverified");
 assert.equal(state.writes,1);
 const stored=JSON.parse([...state.objects.values()][0].text);
 assert.equal(stored.batch_id,BID);
 assert.equal(stored.item_id,IID);
 assert.equal(stored.provider_verified,false);
 assert.equal(stored.evidence_class,"connected_scheduler_reported_unverified");
});
test("A wrong source ID, changed scheduled time or absent approval never creates a receipt",async()=>{
 const {v,manifest,hash}=await fixture();
 for(const opts of [{sourceId:"INTRUDER"},{status:"pending_owner_approval"}]){
  const {env,state}=mock(v,manifest,hash,opts);
  const r=await runSocialScheduleEvidenceIntake(env,NOW);
  assert.equal(r.stored,0);
  assert.equal(state.writes,0);
 }
 const {env,state}=mock({...v,scheduled_at:"2026-11-19T10:00:00+11:00"},manifest,hash);
 assert.equal((await runSocialScheduleEvidenceIntake(env,NOW)).rejected,1);
 assert.equal(state.writes,0);
});
test("A previously saved scheduling receipt is never overwritten or rescheduled",async()=>{
 const {v,manifest,hash}=await fixture();
 const {env,state}=mock(v,manifest,hash,{exists:true});
 const result=await runSocialScheduleEvidenceIntake(env,NOW);
 assert.equal(result.duplicate,1);
 assert.equal(state.writes,0);
 assert.equal(state.reason,"schedule_receipt_already_registered");
});
