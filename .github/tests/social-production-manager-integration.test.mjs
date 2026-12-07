import {privateStudioBucket,privateStudioTest} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("manager is a bounded, owner-only read from persisted evidence and cannot publish",()=>{
 const api=read("../../functions/api/crm/social-production-manager.ts");
 assert.match(api,/requireOwner/);
 assert.match(api,/ewm_social_production_queue/);
 assert.match(api,/WHERE active=1/);
 assert.match(api,/LIMIT 150/);
 assert.doesNotMatch(api,/onRequestPost|UPDATE |INSERT |DELETE |sendEmail|publishPost/);
});
test("scheduled worker owns existing bounded manager; no new paid agent",()=>{
 const worker=read("../../workers/energy-with-mark-follow-up/src/social-production-manager.js");
 const scheduler=read("../../workers/energy-with-mark-follow-up/src/index.js");
 assert.match(worker,/runSocialProductionManager/);
 assert.match(worker,/source_tables_missing/);
 assert.match(worker,/CREATE TABLE IF NOT EXISTS ewm_social_production_queue/);
 assert.match(worker,/ON CONFLICT\(id\) DO UPDATE/);
 assert.match(worker,/await env.DB.batch\(statements\)/);
 assert.match(worker,/video_approved:videoApproved,captions_approved:captionsApproved/);
 assert.match(scheduler,/runSocialProductionManager\(env\)/);
 assert.match(scheduler,/Promise\.all\(\[studioIntake,finishedPosts,scheduleEvidence,publishingQueue\]\)/);
 assert.match(scheduler,/runSocialScheduleEvidenceIntake\(env\)/);
 assert.doesNotMatch(worker,/publishPost\(|sendEmail\(|owner_approved.*INSERT/);
});
test("simple owner view explains status, preserves exact approvals and needs no action for ordinary checks",()=>{
 const html=read("../../crm/social/index.html");
 const ui=read("../../crm/social/production-manager.mjs");
 assert.match(html,/id="ewm-production-manager"/);
 const css=read("../../crm/social/one-click-review.css");
 assert.match(css,/:not\(#ewm-production-manager\)/);
 assert.match(html,/not every ChatGPT Library draft/);
 assert.match(html,/id="ewm-review-together"/);
 assert.ok(html.indexOf('id="ewm-production-manager"')<html.indexOf('id="ewm-review-together"'));
 assert.match(ui,/approved_video_finishing/);
 assert.match(ui,/Corrections returned to production/);
 assert.match(ui,/Historical file references are kept/);
 assert.match(read("../../functions/api/crm/social-production-manager.ts"),/fullInventory\.filter\(x=>x\.stage==="original_not_received"\)/);
 assert.match(ui,/Why this is not ready yet/);
 assert.match(ui,/\/api\/crm\/social-production-manager/);
 assert.doesNotMatch(ui,/method:\s*["']POST|publishPost|approve_batch/);
});


import {runSocialProductionManager} from "../../workers/energy-with-mark-follow-up/src/social-production-manager.js";
import {sha256} from "../../functions/social-content-policy.mjs";
const hash="a".repeat(64);
async function fixtureBatch(id,status="approved_pending_handoff"){
 const manifest_json=JSON.stringify({schema:"ewm-social-batch-v1",batch_id:id,items:[
  {item_id:id+"-1",item_sha256:hash,action_key:hash,concept:"Verified post",asset_sha256:hash},
  {item_id:id+"-2",item_sha256:hash,action_key:hash,concept:"Verified post",asset_sha256:hash}
 ]});
 return {id,status,manifest_json,manifest_sha256:await sha256(manifest_json)};
}
function fakeD1(batches,providerResult){
 const writes=[],reads=[];
 const DB={
  prepare(sql){
   return {sql,values:[],bind(...values){this.values=values;return this},
    async all(){
     reads.push({sql,values:this.values});
     if(sql.includes("sqlite_master"))return {success:true,results:["ewm_internal_transfer_receipts","social_batches","social_provider_receipts"].map(name=>({name}))};
     if(sql.includes("FROM ewm_internal_transfer_receipts"))return {success:true,results:[]};
     if(sql.includes("FROM social_batches WHERE"))return {success:true,results:batches};
     if(sql.includes("FROM social_provider_receipts"))return providerResult;
     throw Error("unexpected read "+sql);
    },
    async run(){writes.push({sql,values:this.values});return {success:true,meta:{changes:1}}}
   };
  },
  async batch(statements){
   writes.push(...statements.map(s=>({sql:s.sql,values:s.values})));
   return statements.map(()=>({success:true,meta:{changes:1}}));
  }
 };
 return {DB,writes,reads};
}
function providerRow(batch,item,state="published"){
 return {batch_id:batch,item_id:item,provider:"native",provider_post_id:"post-"+item,
  evidence_class:"provider_readback_verified",reported_state:state,verified_at:"2026-11-20T00:00:00Z"};
}
privateStudioTest(test,"scheduled manager consumes exact verified publication evidence without recreating scheduling tasks",async()=>{
 const batches=await Promise.all([fixtureBatch("published"),fixtureBatch("scheduled"),fixtureBatch("partial"),fixtureBatch("unapproved","pending_owner_approval")]);
 const providerResult={success:true,results:[
  providerRow("published","published-1"),providerRow("published","published-2"),
  providerRow("published","published-1"),
  providerRow("scheduled","scheduled-1","scheduled"),providerRow("scheduled","scheduled-2","scheduled"),
  providerRow("partial","partial-1"),providerRow("partial","wrong-item"),
  providerRow("unapproved","unapproved-1"),providerRow("unapproved","unapproved-2")
 ]};
 const f=fakeD1(batches,providerResult);
 const result=await runSocialProductionManager({DB:f.DB,EWM_MEDIA:{...privateStudioBucket(),head:async()=>null}},{now:new Date("2026-12-07T03:00:00Z")});
 assert.equal(result.status,"production_queue_refreshed");
 assert.equal(result.verified_published_batches,1);
 assert.equal(result.published,0);
 const batchWrites=f.writes.filter(x=>String(x.values[0]||"").startsWith("batch:"));
 const stages=Object.fromEntries(batchWrites.map(x=>[x.values[0],x.values[5]]));
 assert.equal(stages["batch:published"],undefined);
 assert.equal(stages["batch:scheduled"],"provider_readback_pending");
 assert.equal(stages["batch:partial"],"scheduling_partially_reported");
 assert.equal(stages["batch:unapproved"],"owner_schedule_review");
 assert.deepEqual(f.reads.find(x=>x.sql.includes("FROM social_provider_receipts")).values,["published","scheduled","partial","unapproved"]);
});
privateStudioTest(test,"provider read failure or manifest corruption preserves existing queue without writes",async()=>{
 const b=await fixtureBatch("p");
 for(const result of [{success:false,results:[]},{success:true}]){
  const f=fakeD1([b],result);
  assert.equal((await runSocialProductionManager({DB:f.DB,EWM_MEDIA:{...privateStudioBucket(),head:async()=>null}})).status,"provider_receipt_source_unavailable");
  assert.equal(f.writes.length,0);
 }
 const f=fakeD1([{...b,manifest_sha256:"b".repeat(64)}],{success:true,results:[]});
 assert.equal((await runSocialProductionManager({DB:f.DB,EWM_MEDIA:{...privateStudioBucket(),head:async()=>null}})).status,"batch_manifest_integrity_failed");
 assert.equal(f.writes.length,0);
});

test("Missing protected Studio policy cannot retire or create queue records",async()=>{
 const b=await fixtureBatch("held");const f=fakeD1([b],{success:true,results:[]});
 assert.equal((await runSocialProductionManager({DB:f.DB})).status,"protected_catalogue_unavailable");
 assert.equal(f.writes.length,0);
});
