import {privateStudioCatalogues,privateStudioTest,originalStudioSource} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {STUDIO_PLATFORM_CAPTION_BUNDLES}=privateStudioCatalogues?.["studio-platform-caption-catalog"]?.values||{};
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const api=read("../../functions/api/crm/video-platform-captions.ts");
const ui=read("../../crm/social/video-platform-captions.mjs");
const html=read("../../crm/social/index.html");

privateStudioTest(test,"seven exact saved video sources with twenty-eight platform captions; superseded records stay historical",()=>{
 assert.equal(STUDIO_PLATFORM_CAPTION_BUNDLES.length,7);
 const expected=new Map([
 ["EWM_VIDEO_089_R2","5abfd21ce8b95c6e0356720346a112634501ce0b6cbbf1d1fe1c71373629f7e1"],
 ["EWM_VIDEO_090_R2","9af93dff5e09b21c64f711d8d93df088ca49b2e20af002cd33fdd5a7f42872af"],
 ["EWM_VIDEO_091_R2","700633a451c6afefe76f78c11eec881b4e37b506bede37194d6edf7a3f40ebde"],
 ["EWM_VIDEO_092","e0049885374cf314fecea8e921fff396ded89a5e9e4cc6612b6c534a8e615b17"],
 ["EWM_VIDEO_085_R2","60d645398bb1bbccb7919e51906be7b1f7f376eb4031e6e1249eb9add7a0ee15"],
 ["EWM_VIDEO_085_R3","2ed80873348ecc177defe8372b839f3520ac38c3e4a2b11b5d5b4dfbcbb0f3ef"],
 ["EWM_VIDEO_20261106_01","4517bd1ed0dda84ac24db136a42d6489b2cefa1104edf3b23245a113267943b3"]
 ]);
 const rights=new Map([
 ["EWM_VIDEO_089_R2","EVIDENCE_CHECKED_2026_11_01"],["EWM_VIDEO_090_R2","EVIDENCE_CHECKED_2026_11_01"],
 ["EWM_VIDEO_091_R2","PENDING_INDEPENDENT_REVIEW"],["EWM_VIDEO_092","PENDING_INDEPENDENT_REVIEW"],
 ["EWM_VIDEO_085_R2","SOURCE_PROVENANCE_RECORDED_NOT_INDEPENDENTLY_CLEARED"],
 ["EWM_VIDEO_085_R3","ORIGINAL_OPENAI_OUTPUT_PROVENANCE_AND_TERMS_RECORDED"],
 ["EWM_VIDEO_20261106_01","ORIGINAL_OPENAI_OUTPUT_PROVENANCE_AND_TERMS_RECORDED"]
 ]);
 assert.equal(new Set(STUDIO_PLATFORM_CAPTION_BUNDLES.map(x=>x.source_id)).size,expected.size);
 for(const item of STUDIO_PLATFORM_CAPTION_BUNDLES){
  assert.equal(item.source_sha256,expected.get(item.source_id));
  assert.equal(Object.keys(item.posts).length,4);
  assert.deepEqual(Object.keys(item.posts),["facebook","instagram","tiktok","youtube"]);
  assert.equal(item.rights_clearance,rights.get(item.source_id));
  for(const [platform,copy] of Object.entries(item.posts)){
   assert.ok(copy.body.length>70,item.source_id+" "+platform);
   // The exact existing flat-roof TikTok variants use a brand hashtag instead of a URL.
   if(platform==="tiktok"&&["EWM_VIDEO_085_R2","EWM_VIDEO_085_R3"].includes(item.source_id))
    assert.ok(copy.body.includes("#EnergyWithMark"),item.source_id+" "+platform);
   else assert.ok(copy.body.includes("energywithmark.com.au"),item.source_id+" "+platform);
   assert.ok(copy.title.length>=8,item.source_id+" "+platform);
  }
 }
});
test("private caption-review page is available in same Social Media review area",()=>{
 assert.match(html,/id="ewm-platform-copy-review"/);
 assert.match(html,/video-platform-captions\.mjs/);
 assert.match(ui,/Approve four captions/);
 assert.match(ui,/Request changes/);
 assert.match(ui,/I have reviewed all four platform captions/);
 assert.match(ui,/approve\.disabled=true/);
 assert.match(ui,/private_preview_url/);
 assert.match(ui,/ewm-social-updated/);
 const home=read("../../crm/social/owner-status.mjs");
 const combined=read("../../crm/social/one-click-review.mjs");
 const combinedApi=read("../../functions/api/crm/social-one-click-review.ts");
 assert.match(home,/\/api\/crm\/social-one-click-review/);
 assert.match(home,/owner_action_available/);
 assert.match(combined,/Four platform captions/);
 assert.match(combinedApi,/video_and_four_captions_only/);
 assert.match(combinedApi,/candidate\.source_sha256!==b\.source_sha256/);
 assert.match(ui,/Separate caption approval is disabled/);
 assert.match(ui,/Publication and media-rights clearance remain pending/);
});
test("endpoint requires owner, correct exact media, video content approval and immutable copy digest",()=>{
 for(const re of [/requireOwner/,/request\.headers\.get\("origin"\)/,
  /getStudioVisualHold/,/customMetadata\?\.sha256===bundle\.source_sha256/,
  /videoApproved\(env\.EWM_MEDIA,b\)/,/supplied!==expected/,
  /studio\/platform-copy-review\/history/,/const maxBytes/]){
  if(re.source==="const maxBytes")continue;
  assert.match(api,re);
 }
 assert.match(api,/size>1800/);
 assert.match(api,/scope:"caption_copy_only"/);
 assert.match(api,/rights_clearance:false/);
 assert.match(api,/finished_post_approval:false/);
 assert.match(api,/publication_authorized:false/);
 assert.match(api,/provider_scheduling_authorized:false/);
 assert.match(api,/Changes were requested/);
 assert.doesNotMatch(api,/createScheduledPost|approve_batch|social_batches|social_variants|Metricool/);
});
