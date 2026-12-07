import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isCurrentSocialApproval,loadReadySocialApprovals} from "../../crm/shared/ready-social-approvals.mjs";
import {protectedSocialPreview} from "../../crm/work/social-batch-review.mjs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const id="3903db70-bdc7-4fc6-a681-8abc00000002";
const hash="a".repeat(64);
const mediaHash="262bf0426c66424c0b87e971234fa2c588725e340fa5708b5fcaad641ff7c2ae";
const row={id,status:"pending_owner_approval",manifest_sha256:hash};
const checked={status:"pending_owner_approval",approval_readiness:"current",manifest_sha256:hash,
 batch_review:{batch_id:id,items:[{concept:"Bakery Energy Checks",
 platform:"facebook",media_type:"image",asset_sha256:mediaHash,
 asset_url:"https://energywithmark.com.au/api/social-post-media/"+mediaHash+".png"},
 {concept:"Bakery Energy Checks",platform:"instagram"}]}};

test("Matching exact current batch is owner-ready, but a mismatched/held record is not",()=>{
 assert.equal(isCurrentSocialApproval(row,checked),true);
 assert.equal(isCurrentSocialApproval(row,{...checked,manifest_sha256:"b".repeat(64)}),false);
 assert.equal(isCurrentSocialApproval(row,{...checked,approval_readiness:"held_for_recheck"}),false);
 assert.equal(isCurrentSocialApproval({...row,status:"approved_pending_handoff"},checked),false);
 assert.equal(isCurrentSocialApproval(row,{...checked,batch_review:{batch_id:id,items:[]}}),false);
});
test("Today and guided work receive the same real pending image post, not just an agent reminder",async()=>{
 const visited=[];
 const result=await loadReadySocialApprovals(async path=>{
  visited.push(path);
  if(path==="/api/crm/social-workspace?pending_review=1")return {batches:[row]};
  if(path==="/api/crm/social-workspace?batch_review="+id)return checked;
  throw Error("Unexpected read "+path);
 });
 assert.equal(result.verified,true);
 assert.equal(result.batches.length,1);
 assert.equal(result.batches[0].id,id);
 assert.equal(result.batches[0].title,"Bakery Energy Checks");
 assert.equal(result.batches[0].items.length,2);
 assert.equal(result.held.length,0);
 assert.deepEqual(visited,["/api/crm/social-workspace?pending_review=1",
  "/api/crm/social-workspace?batch_review="+id]);
});
test("An unreviewable or unavailable stored batch is NOT called approval-ready",async()=>{
 const held=await loadReadySocialApprovals(async path=>
  path.includes("pending_review")?{batches:[row]}:{...checked,approval_readiness:"held_for_recheck"});
 assert.equal(held.batches.length,0);
 assert.equal(held.held.length,1);
 const inaccessible=await loadReadySocialApprovals(async path=>{
  if(path.includes("pending_review"))return {batches:[row]};
  throw Error("exact media not verified");
 });
 assert.equal(inaccessible.batches.length,0);
 assert.equal(inaccessible.held.length,1);
});
test("Owner media preview is private for both image and video; foreign URLs are rejected",()=>{
 const artwork={media_type:"image",asset_sha256:mediaHash,
  asset_url:"https://energywithmark.com.au/api/social-post-media/"+mediaHash+".png"};
 assert.equal(protectedSocialPreview(artwork),"/api/crm/artwork-preview/"+mediaHash+".png");
 const video={media_type:"video",asset_sha256:mediaHash,
  asset_url:"https://energywithmark.com.au/api/social-video-media/"+mediaHash+".mp4"};
 assert.equal(protectedSocialPreview(video),"/api/crm/media-preview/"+mediaHash+".mp4");
 assert.equal(protectedSocialPreview({...artwork,asset_url:artwork.asset_url.replace("energywithmark.com.au","other.example")}),null);
 assert.equal(protectedSocialPreview({...artwork,asset_sha256:"b".repeat(64)}),null);
 assert.equal(protectedSocialPreview({...artwork,asset_url:artwork.asset_url+"?view=public"}),null);
});
test("Both screens consume the same verified approval queue; owner actions remain explicit",()=>{
 const today=read("crm/today/whole-day-view.mjs"),work=read("crm/work/work.mjs"),
  review=read("crm/work/social-batch-review.mjs"),server=read("functions/api/crm/social-workspace.ts");
 assert.match(today,/loadReadySocialApprovals\(read\)/);
 assert.match(work,/loadReadySocialApprovals\(read\)/);
 assert.match(work,/renderFinishedSocialBatch\(socialReady\.batches\[0\]/);
 assert.match(review,/Approve this exact post for publishing/);
 assert.match(review,/Request these changes/);
 assert.match(review,/approval_readiness!=="current"/);
 assert.match(review,/request_batch_changes/);
 assert.match(server,/pending_review/);
 assert.match(server,/request_batch_changes/);
 assert.match(server,/owner.email/);
 assert.match(server,/status='held'/);
 assert.doesNotMatch(review,/createScheduledPost|\.publish\(|autoApprove/);
});

test("Open Social Review notices newly delivered approvals without hiding held batches",()=>{
 const review=read("crm/social/standard-post-review.mjs");
 const video=read("crm/social/one-click-review.mjs");
 const html=read("crm/social/index.html");
 assert.match(review,/const queue=await api\("\/api\/crm\/social-workspace\?pending_review=1"\)/);
 assert.match(review,/const held=displayed\.filter/);
 assert.match(review,/for\(const rec of held\)/);
 assert.match(review,/pending\.length\+" saved batch"/);
 assert.match(review,/if\(!pending\.length\)pendingNext\.append/);
 assert.match(review,/window\.addEventListener\("focus"/);
 assert.match(review,/window\.setInterval\(\(\)=>void checkForNewApprovals\(\),120000\)/);
 assert.match(review,/lastQueueFingerprint/);
 assert.match(review,/lastHeldCount>0/);
 assert.match(review,/lastHeldCount=held\.length/);
 assert.match(html,/standard-post-review\.mjs\?v=20261111-date-fix3/);
 assert.match(html,/one-click-review\.mjs\?v=20261111-video-label1/);
 assert.match(video,/No finished video needs your approval in this section/);
 assert.match(review,/action:"approve_batch"/);
 assert.doesNotMatch(review,/autoApprove|autoPublish|autoSchedule|publishAutomatically/);
});
