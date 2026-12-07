import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const markup=read("../../crm/social/index.html");
const bulk=read("../../crm/social/review-together.mjs");
const std=read("../../crm/social/standard-post-review.mjs");
const studio=read("../../functions/api/crm/social-workspace.ts");
const videos=read("../../functions/api/crm/social-one-click-review.ts");
test("one prominent ready-post decision hides prior detailed steps until requested",()=>{
 assert.match(markup,/id="ewm-review-together"/);
 assert.match(markup,/id="ewm-review-together-approve"/);
 assert.match(markup,/id="ewm-individual-review"/);
 assert.equal((markup.match(/id="ewm-review-together"/g)||[]).length,1);
 assert.ok(markup.indexOf('id="ewm-review-together"')<markup.indexOf('id="ewm-individual-review"'));
 assert.match(markup,/review-together\.mjs\?v=20261101-scheduled2/);
});
test("bulk approval reviews exact loaded videos, full platform captions and individual media",()=>{
 assert.match(bulk,/const maxItems=8/);
 assert.match(bulk,/Object\.entries\(rec\.posts\|\|\{\}\)/);
 assert.match(bulk,/for\(const item of rec\.items\)/);
 assert.match(bulk,/loadedmetadata/);
 assert.match(bulk,/media\.addEventListener\("error"/);
 assert.match(bulk,/media\.addEventListener\("load"/);
 assert.match(bulk,/r\.ready&&!r\.failed&&r\.loaded===r\.total/);
 assert.match(bulk,/owner_action_available/);
 assert.match(bulk,/approval_readiness!=="current"/);
 assert.match(bulk,/manifest_sha256!==rec\.hash/);
 assert.match(bulk,/copy_bundle_sha256!==rec\.hash/);
 assert.match(bulk,/action:"approve_batch"/);
 assert.match(bulk,/decision:"owner_approved"/);
 assert.match(bulk,/successful\+\+/);
 assert.match(bulk,/held\+\+/);
});
test("no automatic approval, provider write, scheduling or publication from page preparation",()=>{
 assert.match(std,/autoPreparationAttempted=new Set\(\)/);
 assert.match(std,/\.slice\(0,4\)/);
 assert.match(std,/post\(\{action:"prepare_batch",variant_ids:group\.map\(x=>x\.id\)\}\)/);
 assert.match(std,/autoPreparationAttempted\.add\(key\)/);
 assert.doesNotMatch(std,/automatically.*approve_batch/i);
 assert.doesNotMatch(bulk,/createScheduledPost|sendScheduledPostForReview|publishPost\(/);
 assert.match(studio,/verifyManifestForOwnerReview/);
 assert.match(videos,/await mediaReady\(/);
 assert.match(markup,/Your approval is the permission to publish/);
});

test("simple review cannot hide the whole approval panel or archived approved videos",()=>{
 const css=read("../../crm/social/one-click-review.css");
 const status=read("../../crm/social/owner-status.mjs");
 assert.match(css,/:not\(#ewm-review-together\)/);
 assert.match(css,/:not\(#ewm-individual-review\)/);
 assert.match(css,/\.ewm-approval-panel > :not\(h2\):not\(#ewm-one-click-review\)/);
 assert.match(markup,/id="ewm-review-already-approved"/);
 assert.match(bulk,/approvedVideos/);
 assert.match(bulk,/preflightRecord\?\.blockers/);
 assert.match(bulk,/Promise\.allSettled/);
 assert.match(bulk,/\/api\/crm\/video-release-readiness/);
 assert.match(bulk,/View the four already approved captions/);
 assert.match(status,/video and caption approvals saved/);
 assert.match(status,/A saved approval is not a scheduled or published post/);
});

test("all producer evidence precedes permission to publish and no second owner approval is required",()=>{
 assert.match(videos,/releaseCleared\(evidence,b\)/);
 assert.match(videos,/owner_action_available:hosted&&productionPassed/);
 assert.match(videos,/publication_authorized:decision==="owner_approved"/);
 assert.match(videos,/automatic_scheduling_authorized:decision==="owner_approved"/);
 assert.match(bulk,/Approve & publish/);
 assert.match(markup,/No second approval is required/);
});
