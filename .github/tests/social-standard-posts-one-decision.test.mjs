import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const html=read("../../crm/social/index.html");
const css=read("../../crm/social/one-click-review.css");
const ui=read("../../crm/social/standard-post-review.mjs");
const home=read("../../crm/social/owner-status.mjs");
const api=read("../../functions/api/crm/social-workspace.ts");
const policy=read("../../functions/social-content-policy.mjs");

test("ordinary images/infographics appear in everyday social Review Posts, alongside video",()=>{
 assert.match(html,/id="ewm-one-click-review"/);
 assert.match(html,/id="ewm-standard-post-review"/);
 assert.match(html,/id="ewm-standard-post-pending"/);
 assert.match(html,/id="ewm-standard-post-candidates"/);
 assert.ok(html.indexOf('id="ewm-standard-post-review"')<html.indexOf('id="ewm-video-content-review"'));
 assert.match(html,/standard-post-review\.mjs\?v=20261111-date-fix3/);
 assert.match(css,/ewm-standard-post-review/);
 assert.match(css,/min-height:50px/);
 assert.match(css,/ewm-one-click-review/);
});
test("existing immutable owner review remains the only approval authority",()=>{
 assert.match(ui,/batch_review=/);
 assert.match(ui,/approval_readiness==="current"/);
 assert.match(ui,/current\.manifest_sha256!==record\.hash/);
 assert.match(ui,/action:"approve_batch",batch_id:record\.id,manifest_sha256:record\.hash/);
 assert.match(ui,/result\.status!=="approved_pending_handoff"/);
 assert.match(ui,/not been posted/);
 assert.match(ui,/no post is scheduled|No post is scheduled|does not schedule/i);
 assert.doesNotMatch(ui,/createScheduledPost|publishPost\(|sendEmail\(|Metricool\.create/);
 assert.match(api,/verifyManifestForOwnerReview/);
 assert.match(api,/evaluateSocialWorkOrderFreshness/);
 assert.match(api,/verifySocialPostMedia/);
 assert.match(api,/verifyManifestForOwnerReview\(env,/);
 assert.match(api,/pending_owner_approval/);
});
test("exact creative versions are prepared for review without duplicate approval",()=>{
 assert.match(api,/AS already_batched/);
 assert.match(api,/social_batch_items prior/);
 assert.match(api,/const mediaVerified = await verifyManifestForOwnerReview\(env,manifestText, result\.manifest_sha256\)/);
 assert.match(api,/if \(!mediaVerified\.ok\) return fail/);
 assert.ok(api.indexOf("const mediaVerified = await verifyManifestForOwnerReview") < api.indexOf("const writes = [env.DB.prepare(\"INSERT INTO social_batches"));

 assert.match(ui,/Number\(item\.already_batched\)===1/);
 assert.match(ui,/item\.media_type!=="image"/);
 assert.match(ui,/item\.creative_id\+":"\+item\.revision/);
 assert.match(ui,/variant_ids:items\.map\(x=>x\.id\)/);
 assert.match(ui,/data\.status!=="pending_owner_approval"/);
 assert.match(ui,/box\.remove\(\)/);
 assert.match(ui,/await load\(true\)/);
});
test("exact artwork is shown before approval; failed images disable the button",()=>{
 assert.match(ui,/safeMedia\(item\.asset_url\)/);
 assert.match(ui,/img\.alt=item\.alt_text/);
 assert.match(ui,/video\.controls=true/);
 assert.match(ui,/img\.addEventListener\("error"/);
 assert.match(ui,/controls\.invalid=true/);
 assert.match(ui,/controls\.loaded===controls\.total/);
 assert.match(ui,/approval\.disabled=!ready\|\|running/);
 assert.match(ui,/item\.body\|\|"No caption"/);
 assert.match(ui,/item\.rights_basis/);
 assert.match(ui,/item\.publish_at/);
 assert.doesNotMatch(ui,/innerHTML|window\.confirm|checkbox/);
});
test("social home shows current approval decisions and approved work still awaiting provider evidence",()=>{
 assert.match(home,/\/api\/crm\/social-one-click-review/);
 assert.match(home,/loadReadySocialApprovals\(read\)/);
 assert.match(home,/videoNeeds\+\(standardReady\?\?0\)/);
 assert.match(home,/reported_receipt_count/);
 assert.match(home,/approvedNoReceipt>0/);
 assert.match(home,/link\.href="#view=approved"/);
 assert.match(home,/window\.setInterval/);
 assert.match(home,/image-post approval status not verified/);
 assert.match(home,/No new approval is needed/);
 assert.doesNotMatch(home,/autoPublish|autoApprove|schedulePost\(/);
});
test("carousel and publication claims remain honest",()=>{
 assert.match(html,/Multi-image carousels need a verified multi-image publishing workflow/);
 assert.match(html,/does not publish it/);
 assert.match(ui,/provider results must be checked separately/i);
 assert.match(policy,/expectedHash/);
 assert.match(policy,/verifyHostedAsset/);
});
