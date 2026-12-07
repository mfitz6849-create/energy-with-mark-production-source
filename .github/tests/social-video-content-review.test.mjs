import {privateStudioCatalogues,privateStudioTest,originalStudioSource} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const api=read("../../functions/api/crm/video-content-review.ts");
const html=read("../../crm/social/index.html");
const client=read("../../crm/social/video-content-review.mjs");
const status=read("../../crm/social/owner-status.mjs");
test("social owner review shows a private player and clear decisions",()=>{
 assert.match(html,/id="ewm-video-content-review"/);
 assert.match(html,/video-content-review\.mjs/);
 for(const item of ["Approve video content","Request changes","I watched this exact video","video_content_only"]){
  assert.ok(client.includes(item)||api.includes(item),item);
 }
 assert.match(client,/player\.controls=true/);
 assert.match(client,/private_preview_url/);
 assert.match(client,/approve\.disabled=true/);
 // The everyday decision now belongs to the combined exact-video/caption queue.
 const combined=read("../../crm/social/one-click-review.mjs");
 const combinedApi=read("../../functions/api/crm/social-one-click-review.ts");
 assert.match(status,/\/api\/crm\/social-one-click-review/);
 assert.match(status,/owner_action_available/);
 assert.match(status,/Post status is unavailable. Nothing is assumed approved/);
 assert.match(combined,/video\.controls=true/);
 assert.match(combined,/video\.src=item\.private_preview_url/);
 assert.match(combinedApi,/private_preview_url:hosted\?/);
 assert.match(combinedApi,/Private video storage is unavailable/);
 assert.match(combinedApi,/requireOwner/);
 assert.match(client,/Separate video-only approval is disabled|separate video-only approval is disabled/);
});
test("video-content approval cannot schedule or publish",()=>{
 assert.match(api,/requireOwner/);
 assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/getStudioVisualHold/);
 assert.match(api,/await hosted\(env\.EWM_MEDIA,c\)/);
 assert.match(api,/const maxBytes=2500/);
 assert.match(api,/request\.body\.getReader\(\)/);
 assert.match(api,/size>maxBytes/);
 assert.match(api,/studio\/video-owner-review\/history/);
 assert.match(api,/scope:"video_content_only"/);
 assert.match(api,/rights_clearance:false/);
 assert.match(api,/platform_post_approval:false/);
 assert.match(api,/publication_authorized:false/);
 assert.match(api,/scheduled:false/);
 assert.doesNotMatch(api,/approve_batch|metricool|providerExecution|social_batches|social_batch_items|social_variants/);
});
test("file-matching and privacy rules are not relaxed",()=>{
 const staging=read("../../functions/api/crm/media-staging.ts");
 const preview=read("../../functions/api/crm/media-preview/[filename].ts");
 assert.match(staging,/digest!==candidate\.sha256/);
 assert.match(staging,/candidate\.visual_hold/);
 assert.match(staging,/state:"held"/);
 assert.match(preview,/requireOwner/);
 assert.match(preview,/private, no-store/);
 assert.match(api,/obj\.customMetadata\?\.sha256===c\.sha256/);
 assert.match(staging,/loadPrivateStudioPolicy/);
});
privateStudioTest(test,"Original visual holds remain preserved",()=>{
 const holds=originalStudioSource("studio-video-visual-holds");
 assert.match(holds,/EWM_VIDEO_087/);
 assert.match(holds,/rejected_persistent_footer_and_progress_dots/);
});
