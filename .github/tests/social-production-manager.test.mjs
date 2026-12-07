import test from "node:test";
import assert from "node:assert/strict";
import {planSocialProductionQueue} from "../../functions/social-production-manager.mjs";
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
