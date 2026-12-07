import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("public video only after exact source/rights/brand/media and persisted owner approval",()=>{
 const src=read("../../functions/api/social-video-media/[filename].ts");
 assert.match(src,/brand_check==="verified_against_current_master"/);
 assert.match(src,/rights_check==="cleared_with_independent_evidence"/);
 assert.match(src,/getStudioVisualHold/);
 assert.match(src,/sources\.length>1/);
 assert.match(src,/batchApproved\(env,digest,sourceId\)/);
 assert.match(src,/state='verified_private'/);
 assert.match(src,/received\?\.transfer_id/);
 assert.match(src,/if\(!approved\)return notFound\(\)/);
 assert.match(src,/source_kind!=="verified_studio_video"/);
 assert.match(src,/copy_bundle_sha256===copyDigest/);
 assert.match(src,/sha256\(bytes\)!==digest/);
 assert.match(src,/headOnly\?null:bytes/);
 assert.doesNotMatch(src,/onRequestPost|UPDATE |INSERT |DELETE |createScheduledPost/);
});
privateStudioTest(test,"only two independently checked originals become release-ready; flawed bakery and time-of-use stay held",()=>{
 const s=originalStudioSource("studio-video-release-evidence");
 const a=s.slice(s.indexOf('"source_id": "EWM_VIDEO_089_R2"'),s.indexOf('"source_id": "EWM_VIDEO_090_R2"'));
 const b=s.slice(s.indexOf('"source_id": "EWM_VIDEO_090_R2"'),s.indexOf('"source_id": "EWM_VIDEO_091_R2"'));
 const c=s.slice(s.indexOf('"source_id": "EWM_VIDEO_091_R2"'),s.indexOf('"source_id": "EWM_VIDEO_092"'));
 for(const x of [a,b]){
  assert.match(x,/verified_against_current_master/);
  assert.match(x,/cleared_with_independent_evidence/);
  assert.match(x,/release_audit/);
 }
 assert.match(c,/needs_master_visual_comparison/);
 assert.match(c,/source_provenance_recorded_not_independently_cleared/);
});
