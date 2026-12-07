import test from "node:test";
import assert from "node:assert/strict";
import {planSocialProductionQueue,collectVerifiedBatchItems} from "../../functions/social-production-manager.mjs";
const a="a".repeat(64),b="b".repeat(64),c="c".repeat(64);
const cat=[
 {kind:"video",source_id:"EWM_VIDEO_900",title:"Finished approved farm energy video",
  library_path:"/Energy With Mark/Social Media Studio/farm.mp4",source_sha256:a},
 {kind:"static_artwork",source_id:"EWM_V900_FB",title:"Current photo-realistic factory graphic",
  library_path:"/Energy With Mark/Social Media Studio/factory.png",source_sha256:b}
];
test("approved current video is highest priority and does not require repeating content approval",()=>{
 const r=planSocialProductionQueue({catalogue:cat,receipts:[
 {kind:"social_video",source_id:"EWM_VIDEO_900",sha256:a,state:"verified_private"},
 {kind:"social_artwork",source_id:"EWM_V900_FB",sha256:b,state:"verified_private"}
 ],videoDecisions:[{source_id:"EWM_VIDEO_900",sha256:a,video_approved:true,captions_approved:true}],
 releaseEvidence:[{source_id:"EWM_VIDEO_900",brand_check:"needs_master_visual_comparison",rights_check:"not_cleared"}]});
 assert.equal(r.items[0].stage,"approved_release_checks");
 assert.equal(r.items[0].priority,0);
 assert.equal(r.items[0].approval_needed,false);
 assert.equal(r.items[1].stage,"post_package_needed");
 assert.equal(r.summary.approved_video_release_work,1);
 assert.ok(r.items.every(x=>x.publishing_authorized===false));
});
test("unmatched and untrusted package receipts can never become ready posts",()=>{
 const r=planSocialProductionQueue({catalogue:cat,receipts:[
 {kind:"social_video",source_id:"EWM_VIDEO_900",sha256:c,state:"verified_private"},
 {kind:"social_post_package",transfer_id:"test-id",sha256:c,state:"held",filename:"test.json"}
 ]});
 assert.ok(r.items.some(x=>x.stage==="source_reconciliation_needed"));
 assert.ok(r.items.some(x=>x.stage==="package_validation_needed"));
 assert.ok(r.items.some(x=>x.stage==="original_not_received"));
 assert.equal(r.summary.posts_published_by_manager,0);
});
test("known publishing batches remain distinct from video content approval",()=>{
 const r=planSocialProductionQueue({batches:[
 {id:"p1",status:"approved_pending_handoff"},
 {id:"p2",status:"pending_owner_approval"},
 {id:"p3",status:"reported_unverified"}
 ]});
 assert.equal(r.summary.scheduling_tasks,1);
 assert.equal(r.summary.owner_decisions,1);
 assert.ok(r.items.every(x=>x.publishing_authorized===false));
});
test("outdated or duplicate catalogue entries are not elevated to approval",()=>{
 const r=planSocialProductionQueue({catalogue:[cat[0],{...cat[0],source_id:"EWM_VIDEO_900_R2",source_sha256:b,
 library_path:"/Energy With Mark/Social Media Studio/farm_r2.mp4"}]});
 assert.ok(r.items.every(x=>x.stage==="original_not_received"));
 assert.equal(r.items.length,1);
});


test("verified publication evidence is item-scoped, unique and distinct from scheduling",()=>{
 const good={batch_id:"p",item_id:"one",provider:"native",provider_post_id:"post1",
  reported_state:"published",evidence_class:"provider_readback_verified",verified_at:"2026-11-20T00:00:00Z"};
 const r=collectVerifiedBatchItems("p",[{item_id:"one"},{item_id:"two"},{item_id:"three"}],[
  good,{...good,provider_post_id:"duplicate"},
  {...good,item_id:"two",reported_state:"scheduled"},
  {...good,item_id:"three",evidence_class:"owner_reported_unverified"},
  {...good,item_id:"three",verified_at:"not-a-date"},
  {...good,item_id:"outside"},
  {...good,batch_id:"other",item_id:"three"},
  {...good,item_id:"three",reported_state:"failed"}
 ]);
 assert.deepEqual([...r.reported],["one","two"]);
 assert.deepEqual([...r.published],["one"]);
});
test("fully published exact approved batch is retired without remaking its original media",()=>{
 const batch={id:"p",status:"approved_pending_handoff",manifest:{items:[
  {item_id:"one",asset_sha256:a},{item_id:"two",asset_sha256:a}
 ]},reported_count:2,verified_published_count:2};
 const r=planSocialProductionQueue({catalogue:cat,batches:[batch]});
 assert.deepEqual(r.completed_batch_ids,["batch:p"]);
 assert.equal(r.summary.verified_published_batches,1);
 assert.ok(!r.items.some(x=>x.id==="batch:p"||x.source_id==="EWM_VIDEO_900"));
 assert.equal(r.summary.posts_published_by_manager,0);
});
test("scheduled, partial, unapproved and inconsistent evidence cannot retire an approved batch",()=>{
 const manifest={items:[{item_id:"one"},{item_id:"two"}]};
 const r=planSocialProductionQueue({batches:[
  {id:"scheduled",status:"approved_pending_handoff",manifest,reported_count:2,verified_published_count:0},
  {id:"partial",status:"approved_pending_handoff",manifest,reported_count:2,verified_published_count:1},
  {id:"one",status:"approved_pending_handoff",manifest,reported_count:1,verified_published_count:1},
  {id:"unapproved",status:"pending_owner_approval",manifest,reported_count:2,verified_published_count:2},
  {id:"inconsistent",status:"approved_pending_handoff",manifest,reported_count:0,verified_published_count:2},
  {id:"invalid-count",status:"approved_pending_handoff",manifest,reported_count:2,verified_published_count:99},
  {id:"empty",status:"approved_pending_handoff",manifest:{items:[]},reported_count:0,verified_published_count:0}
 ]});
 assert.deepEqual(r.completed_batch_ids,[]);
 const stages=Object.fromEntries(r.items.map(x=>[x.id,x.stage]));
 assert.equal(stages["batch:scheduled"],"provider_readback_pending");
 assert.equal(stages["batch:partial"],"provider_readback_pending");
 assert.equal(stages["batch:one"],"scheduling_partially_reported");
 assert.equal(stages["batch:unapproved"],"owner_schedule_review");
 assert.equal(stages["batch:inconsistent"],"scheduling_pending");
 assert.equal(stages["batch:invalid-count"],"provider_readback_pending");
 assert.equal(stages["batch:empty"],"scheduling_pending");
 assert.ok(r.items.every(x=>x.publishing_authorized===false));
});
