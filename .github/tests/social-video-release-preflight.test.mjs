import {privateStudioCatalogues,privateStudioTest,originalStudioSource} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {VIDEO_RELEASE_EVIDENCE}=privateStudioCatalogues?.["studio-video-release-evidence"]?.values||{};
const {STUDIO_PLATFORM_CAPTION_BUNDLES}=privateStudioCatalogues?.["studio-platform-caption-catalog"]?.values||{};
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const api=read("../../functions/api/crm/video-release-readiness.ts");
const ui=read("../../crm/social/video-release-readiness.mjs");
const html=read("../../crm/social/index.html");

privateStudioTest(test,"release records and caption bundles stay paired by exact source version",()=>{
 assert.deepEqual(VIDEO_RELEASE_EVIDENCE.map(x=>x.source_id),
  ["EWM_VIDEO_089_R2","EWM_VIDEO_090_R2","EWM_VIDEO_091_R2","EWM_VIDEO_092","EWM_VIDEO_085_R2","EWM_VIDEO_085_R3","EWM_VIDEO_20261106_01"]);
 assert.deepEqual(VIDEO_RELEASE_EVIDENCE.map(x=>x.source_id),
  STUDIO_PLATFORM_CAPTION_BUNDLES.map(x=>x.source_id));
 const combinedApi=read("../../functions/api/crm/social-one-click-review.ts");
 assert.match(combinedApi,/e\.source_sha256===b\.source_sha256/);
 for(const x of VIDEO_RELEASE_EVIDENCE){
  const bundle=STUDIO_PLATFORM_CAPTION_BUNDLES.find(b=>b.source_id===x.source_id);
  assert.ok(bundle);
  // Historical source-only records cannot pass the exact fingerprint release gate.
  if(["EWM_VIDEO_085_R3","EWM_VIDEO_20261106_01"].includes(x.source_id))
   assert.equal(x.source_sha256,bundle.source_sha256);
  else assert.ok(!x.source_sha256||x.source_sha256===bundle.source_sha256);
  assert.ok(x.source_document.endsWith(".json"));
  assert.ok(x.source_qa.endsWith(".json"));
  assert.ok(x.fact_sources.every(s=>s.startsWith("https://")));
  assert.ok(x.recommended_action.length>25);
 }
 const r2=VIDEO_RELEASE_EVIDENCE.find(x=>x.source_id==="EWM_VIDEO_085_R2");
 assert.equal(r2.brand_check,"verified_against_current_master");
 assert.match(r2.rights_check,/not_independently_cleared/);
 assert.equal(r2.platform_overlay_check,"pending_native_ui_preview");
 assert.match(r2.rights_reason,/usage terms/);
 assert.equal(VIDEO_RELEASE_EVIDENCE.find(x=>x.source_id==="EWM_VIDEO_092").brand_check,
  "must_correct_logo_before_release");
});

test("owner-only release preflight is read-only and exposes one combined decision state",()=>{
 for(const regex of [
  /requireOwner/,/hostname.toLowerCase\(\)==="energywithmark.com.au"/,
  /source_kind==="verified_studio_video"/,/getStudioVisualHold/,
  /video\?\.source_sha256===digest/,/video\?\.decision==="content_approved"/,
  /reviewed\?\.copy_bundle_sha256===captionDigest/,
  /reviewed\?\.decision==="copy_approved"/,/source_id:e.source_id/,
  /oneOwnerDecisionComplete/,/owner_action_available:hosted/]){
  assert.match(api,regex);
 }
 assert.doesNotMatch(api,/export const onRequestPost/);
 assert.match(api,/scheduled:false,published:false/);
 assert.match(ui,/Single owner decision for this video and its four captions/);
 assert.match(read("../../crm/social/one-click-review.css"),/#ewm-review-together\{display:none!important/);
 assert.match(ui,/still held on producer checks/);
 assert.doesNotMatch(ui,/schedulePost\(|createScheduledPost|publishPost\(|releaseMedia\(/);
 assert.match(html,/One approval for each finished post/);
});
