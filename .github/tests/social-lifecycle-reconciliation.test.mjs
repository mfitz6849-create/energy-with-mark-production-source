import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planSocialProductionQueue} from "../../functions/social-production-manager.mjs";
import {classifySocialPublishingItem,socialPublishingSummary} from "../../functions/social-lifecycle-policy.mjs";

const H="a".repeat(64),NOW=new Date("2026-11-08T00:00:00+11:00");
const media={kind:"static_artwork",source_id:"EWM_IMAGE_LIFECYCLE_TEST",
 title:"Practical Bakery Energy Tips For Australian Business Owners",
 library_path:"/Energy With Mark/Social Media Studio/test.png",source_sha256:H};
const batch={id:"batch-1",status:"approved_pending_handoff",
 manifest:{items:[{platform:"facebook",media_type:"image",asset_sha256:H,
 studio_source_id:media.source_id,concept:"Bakery power checks"},
 {platform:"instagram",media_type:"image",asset_sha256:H,
 studio_source_id:media.source_id,concept:"Bakery power checks"}]}};

test("A finished recorded package removes obsolete producer and repeated package-check jobs",()=>{
 const result=planSocialProductionQueue({catalogue:[media],batches:[batch],
  receipts:[{kind:"social_artwork",source_id:media.source_id,sha256:H,state:"verified_private"},
   {kind:"social_post_package",transfer_id:"t123",source_id:media.source_id,sha256:H,
    filename:"finished.json",state:"held",reason:"finished_post_registered_for_owner_review"}]});
 assert.equal(result.items.length,1,JSON.stringify(result.items));
 assert.equal(result.items[0].stage,"scheduling_pending");
 assert.equal(result.summary.image_packages_to_finish,0);
 assert.equal(result.summary.packages_to_check,0);
 assert.equal(result.summary.scheduling_tasks,1);
});
test("Reports never cause duplicate schedule jobs, but are not claimed as confirmed provider publications",()=>{
 const partial=planSocialProductionQueue({batches:[{...batch,reported_count:1}]});
 assert.equal(partial.items[0].stage,"scheduling_partially_reported");
 assert.match(partial.items[0].detail,/1 of 2/);
 const all=planSocialProductionQueue({batches:[{...batch,reported_count:2}]});
 assert.equal(all.items[0].stage,"provider_readback_pending");
 assert.equal(all.summary.scheduling_tasks,0);
 assert.equal(all.items[0].publishing_authorized,false);
});
test("Owner correction is retained as one internal production job and not a fresh owner approval",()=>{
 const result=planSocialProductionQueue({batches:[{...batch,status:"held",
  owner_feedback:"Please replace the small text with clearer subtitles."}]});
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].stage,"producer_correction_requested");
 assert.equal(result.items[0].approval_needed,false);
 assert.match(result.items[0].blockers[0],/clearer subtitles/);
});
test("An approved post with no provider report remains to be scheduled, not published",()=>{
 const result=classifySocialPublishingItem({batchStatus:"approved_pending_handoff",
  publishAt:"2026-11-18T10:00:00+11:00",now:NOW});
 assert.equal(result.state,"approved_awaiting_schedule");
 assert.equal(result.provider_verified,false);
});
test("Private Work receipts are reported, not provider verified; they suppress rescheduling",()=>{
 const x=classifySocialPublishingItem({batchStatus:"approved_pending_handoff",
  workReceipt:{outcome:"scheduled",provider:"socialchamp"},now:NOW});
 assert.equal(x.state,"scheduled_reported_unverified");
 assert.equal(x.provider_verified,false);
 assert.match(x.next_action,/do not schedule twice/);
});
test("Provider confirmed status requires exact documented provider readback evidence",()=>{
 const base={batchStatus:"approved_pending_handoff",now:NOW};
 const forged=classifySocialPublishingItem({...base,providerReceipt:{
  reported_state:"published",evidence_class:"owner_reported_unverified",
  verified_at:"2026-11-08T00:00:00Z"}});
 assert.equal(forged.state,"published_reported_unverified");
 const actual=classifySocialPublishingItem({...base,providerReceipt:{
  reported_state:"published",evidence_class:"provider_readback_verified",
  verified_at:"2026-11-08T00:00:00Z"}});
 assert.equal(actual.state,"published_provider_confirmed");
 assert.equal(actual.provider_verified,true);
});
test("An expired approval never silently schedules late",()=>{
 const x=classifySocialPublishingItem({batchStatus:"approved_pending_handoff",
  publishAt:"2026-11-01T12:00:00+11:00",now:NOW});
 assert.equal(x.state,"approval_time_expired");
 assert.equal(x.owner_action,false);
});
test("One report and one outstanding platform have separate truthful states",()=>{
 const items=[
  {...classifySocialPublishingItem({batchStatus:"approved_pending_handoff",
    workReceipt:{outcome:"scheduled"},now:NOW})},
  {...classifySocialPublishingItem({batchStatus:"approved_pending_handoff",
    publishAt:"2026-11-18T12:00:00+11:00",now:NOW})}
 ];
 const report=socialPublishingSummary(items);
 assert.equal(report.posts_total,2);
 assert.equal(report.scheduled_reported_unverified,1);
 assert.equal(report.approved_awaiting_schedule,1);
 assert.equal(report.provider_verified_live,0);
 assert.equal(report.system_scheduling_work,1);
});
test("The dashboard only reads private reports and never posts without owner/provider permission",()=>{
 const source=readFileSync(new URL("../../functions/api/crm/social-lifecycle.ts",import.meta.url),"utf8");
 assert.match(source,/requireOwner/);
 assert.match(source,/social\/work-schedule-receipts\/v1/);
 assert.match(source,/provider_live_poll_performed:false/);
 assert.match(source,/automatic_provider_posting_available:false/);
 assert.doesNotMatch(source,/createScheduledPost\(|\.publish\(|fetch\("https:\/\/api\./);
});
