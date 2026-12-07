import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {STUDIO_PLATFORM_CAPTION_BUNDLES}=privateStudioCatalogues?.["studio-platform-caption-catalog"]?.values||{};
const {VIDEO_RELEASE_EVIDENCE}=privateStudioCatalogues?.["studio-video-release-evidence"]?.values||{};
const {RECENT_HELD_STUDIO_CANDIDATES}=privateStudioCatalogues?.["studio-recent-library-candidates"]?.values||{};
import {screenRecentStudioCandidates} from "../../functions/studio-candidate-version-policy.mjs";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const oneClickApi=read("../../functions/api/crm/social-one-click-review.ts");
const releaseApi=read("../../functions/api/crm/video-release-readiness.ts");
const oneClickUi=read("../../crm/social/one-click-review.mjs");
const contentApi=read("../../functions/api/crm/video-content-review.ts");
const captionApi=read("../../functions/api/crm/video-platform-captions.ts");

privateStudioTest(test,"EWM_VIDEO_085_R2 preserves exact lineage and binds the four unchanged captions",()=>{
 const item=STUDIO_PLATFORM_CAPTION_BUNDLES.find(x=>x.source_id==="EWM_VIDEO_085_R2");
 assert.ok(item);
 assert.equal(item.original_video_id,"EWM_VIDEO_085");
 assert.equal(item.original_video_sha256,"9aaca1ad6c5c9a384365b2c81a092dd0184c310156abfcfa5f6c73604fde9497");
 assert.equal(item.source_sha256,"60d645398bb1bbccb7919e51906be7b1f7f376eb4031e6e1249eb9add7a0ee15");
 assert.deepEqual(Object.keys(item.posts),["facebook","instagram","tiktok","youtube"]);
 assert.equal(item.posts.youtube.title,item.title);
 const screened=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES);
 const r1=screened.find(x=>x.source_id==="EWM_VIDEO_085");
 const r2=screened.find(x=>x.source_id==="EWM_VIDEO_085_R2");
 assert.ok(r1&&r2);
 assert.equal(r1.eligible_for_owner_intake,false);
 assert.equal(r1.superseded_by,"EWM_VIDEO_085_R3");
 assert.equal(r2.eligible_for_owner_intake,false);
 assert.equal(r2.superseded_by,"EWM_VIDEO_085_R3");
 const r3=screened.find(x=>x.source_id==="EWM_VIDEO_085_R3");
 assert.equal(r3.eligible_for_owner_intake,true);
});

privateStudioTest(test,"brand check passes while missing usage terms and native previews keep release held",()=>{
 const evidence=VIDEO_RELEASE_EVIDENCE.find(x=>x.source_id==="EWM_VIDEO_085_R2");
 assert.ok(evidence);
 assert.equal(evidence.brand_check,"verified_against_current_master");
 assert.match(evidence.rights_check,/not_independently_cleared/);
 assert.equal(evidence.platform_overlay_check,"pending_native_ui_preview");
 assert.match(evidence.rights_reason,/usage terms/);
 const releaseReady=evidence.brand_check==="verified_against_current_master"&&
  evidence.rights_check==="cleared_with_independent_evidence"&&
  (!evidence.platform_overlay_check||evidence.platform_overlay_check==="verified_native_ui_preview");
 assert.equal(releaseReady,false);
 assert.match(oneClickApi,/releaseHoldReasons/);
 assert.match(oneClickApi,/production_hold_reasons/);
 assert.match(oneClickApi,/owner_action_available:hosted&&productionPassed/);
 assert.match(releaseApi,/overlayReady/);
 assert.match(releaseApi,/oneOwnerDecisionComplete/);
});

test("one review card shows the exact ID, playable preview, four captions and a single gated action",()=>{
 assert.match(oneClickApi,/source_id:b\.source_id,title:b\.title,original_video_id:b\.original_video_id/);
 assert.match(oneClickUi,/Video ID:/);
 assert.match(oneClickUi,/private_preview_url/);
 assert.match(oneClickUi,/copies\.open=true/);
 assert.match(oneClickUi,/Approve to publish/);
 assert.match(oneClickUi,/approve\.disabled=true/);
 assert.match(oneClickUi,/one owner approval will cover this exact video and all four captions/i);
 assert.match(oneClickUi,/Corrected from/);
 assert.match(contentApi,/combined_owner_review/);
 assert.match(captionApi,/combined_owner_review:true/);
 assert.match(contentApi,/separate video approvals are disabled/);
 assert.match(captionApi,/separate caption approvals are disabled/);
 assert.doesNotMatch(oneClickApi,/Metricool|createScheduledPost|publishPost/);
});
