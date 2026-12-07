import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const api=read("../../functions/api/crm/social-one-click-review.ts");
const ui=read("../../crm/social/one-click-review.mjs");
const css=read("../../crm/social/one-click-review.css");
const html=read("../../crm/social/index.html");
const home=read("../../crm/social/owner-status.mjs");
const front=read("../../crm/shared/owner-front-door.mjs");
const video=read("../../functions/api/crm/video-content-review.ts");
const caption=read("../../functions/api/crm/video-platform-captions.ts");
const ready=read("../../functions/api/crm/video-release-readiness.ts");

test("one button approves exact video plus all four captions, no extra checkbox or confirmation",()=>{
 assert.match(html,/id="ewm-one-click-review"/);
 assert.match(html,/one-click-review\.mjs/);
 assert.match(ui,/Approve/);
 assert.match(ui,/request\(\{method:"POST"/);
 assert.match(ui,/decision:"owner_approved"|submit\(item,"owner_approved"/);
 assert.match(ui,/Request changes/);
 assert.doesNotMatch(ui,/window\.confirm|checkbox|alert\(/);
 assert.match(ui,/details/);
 assert.match(css,/min-height:50px/);
 assert.match(css,/ewm-simple-mode\[data-ewm-view="review"\]/);
 assert.match(front,/One click approves the whole post/);
});
test("owner review is authenticated, origin protected, immutable, idempotent and nonpublishing",()=>{
 for(const x of [/requireOwner/,/energywithmark.com.au/,/request\.headers\.get\("origin"\)/,
  /size>1400/,/customMetadata\?\.source_id===b.source_id/,/source_kind==="verified_studio_video"/,
  /getStudioVisualHold/,/copy_bundle_sha256/,/given!==expected/,
  /studio\/owner-one-click\/history/,/already_approved:true/,/Changes need a new|Requested changes need a new/,
  /releaseCleared/,/publication_authorized:decision==="owner_approved"/,/automatic_scheduling_authorized:decision==="owner_approved"/]){
  assert.match(api,x);
 }
 assert.doesNotMatch(api,/Metricool|createScheduledPost|approve_batch|social_batches|social_variants/);
 assert.match(api,/must_correct_logo_before_release/);
 assert.match(api,/not found/);
});
test("old saved approvals carry forward and new one-click decision is acknowledged by legacy reads",()=>{
 assert.match(api,/existing_saved_decisions/);
 assert.match(api,/v\?\.decision==="content_approved"/);
 assert.match(api,/c\?\.decision==="copy_approved"/);
 assert.match(video,/studio\/owner-one-click\/latest/);
 assert.match(caption,/studio\/owner-one-click\/latest/);
 assert.match(ready,/studio\/owner-one-click\/latest/);
 assert.match(home,/social-one-click-review/);
 assert.match(home,/Nothing needs your approval right now/);
 assert.doesNotMatch(home,/video-content-review|video-platform-captions|studio-library/);
 assert.match(home,/social-workspace/);
});

test("everyday review hides finished work unless a decision is required",()=>{
 assert.match(ui,/items\.filter\(x=>x\.owner_action_available\)/);
 assert.match(ui,/already approved — view if needed/);
 assert.match(ui,/being prepared or corrected — no action needed/);
 // The owner-facing empty-state message belongs to owner-status.mjs, not this card renderer.
 assert.match(css,/\.ewm-one-archive/);
 assert.doesNotMatch(ui,/window\.confirm|checkbox/);
});

test("one-click review links transferred file metadata only to exact source identity and does not grant rights",()=>{
 assert.match(api,/verifiedVideoTransfers\(env\)/);
 assert.match(api,/WHERE kind='social_video' AND state='verified_private'/);
 assert.match(api,/const receiptKey=b\.source_id/);
 assert.match(api,/auto_transfer_verified:receivedAutomatically/);
 assert.match(api,/unmatched_verified_video_receipts/);
 assert.match(ui,/Original video received automatically and verified privately/);
 assert.match(ui,/not yet linked to a finished post and captions/);
 assert.doesNotMatch(api,/UPDATE ewm_internal_transfer_receipts|DELETE FROM ewm_internal_transfer_receipts/);
});
test("overlapping social refreshes render one atomic archive without duplicate panels",()=>{
 assert.match(ui,/const seq=\+\+loadSequence/);
 assert.match(ui,/if\(seq!==loadSequence\)return/);
 assert.match(ui,/document\.createDocumentFragment\(\)/);
 assert.match(ui,/list\.replaceChildren\(next\)/);
 assert.equal((html.match(/id="ewm-one-click-list"/g)||[]).length,1);
});
