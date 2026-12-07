import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {reconcilePrivateStudioReceipts} from "../../functions/internal-transfer-reconcile.mjs";
const {RECENT_HELD_STUDIO_CANDIDATES}=privateStudioCatalogues?.["studio-recent-library-candidates"]?.values||{};

test("reconciliation uses exact source identity, immutable digest, and valid receipt state",()=>{
 const sha="a".repeat(64), other="b".repeat(64);
 const c=[{kind:"video",source_id:"EWM_VIDEO_901",title:"A video source example",library_path:"/Energy With Mark/Social Media Studio/example.mp4",source_sha256:sha},
  {kind:"static_artwork",source_id:"EWM_IMAGE_901",title:"Artwork source example",library_path:"/Energy With Mark/Social Media Studio/example.png",source_sha256:other}];
 const r=reconcilePrivateStudioReceipts(c,[
  {kind:"social_video",source_id:"EWM_VIDEO_901",sha256:other,state:"verified_private"},
  {kind:"social_video",source_id:"EWM_VIDEO_901",sha256:sha,state:"verified_private",received_at:"2026-11-01 05:01:11"}
 ]);
 assert.equal(r.current_source_count,2);
 assert.equal(r.confirmed_private_count,1);
 assert.equal(r.not_confirmed_count,1);
 assert.equal(r.sources[0].state,"verified_private");
 assert.equal(r.sources[1].state,"not_confirmed");
 assert.equal(r.sources[0].received_at,"2026-11-01 05:01:11");
});
test("superseded video versions never inflate missing active originals",()=>{
 const a="a".repeat(64),b="b".repeat(64);
 const records=[{kind:"video",source_id:"EWM_VIDEO_902",title:"Original outdated video",library_path:"/Energy With Mark/Social Media Studio/old.mp4",source_sha256:a},
 {kind:"video",source_id:"EWM_VIDEO_902_R2",title:"New original for review",library_path:"/Energy With Mark/Social Media Studio/new.mp4",source_sha256:b}];
 const r=reconcilePrivateStudioReceipts(records,[]);
 assert.equal(r.current_source_count,1);
 assert.equal(r.superseded_count,1);
 assert.equal(r.not_confirmed_count,1);
 assert.equal(r.sources[0].state,"superseded");
});
test("Production readback reveals source-level receipts without exposing attached JSON or customer messaging actions",async()=>{
 const [api,client,home,systemHealth]=await Promise.all([
  readFile(new URL("../../functions/api/crm/internal-transfer-status.ts",import.meta.url),"utf8"),
  readFile(new URL("../../crm/shared/internal-transfer-status.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm/business/index.html",import.meta.url),"utf8"),
  readFile(new URL("../../crm/system-health/index.html",import.meta.url),"utf8")]);
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/reconcilePrivateStudioReceipts/);
 assert.match(api,/ORDER BY received_at DESC LIMIT 300/);
 assert.doesNotMatch(api,/held_payload|onRequestPost|UPDATE ewm_internal_transfer_receipts/);
 assert.match(client,/data-ewm-private-transfer-register/);
 assert.match(client,/Array\.isArray\(data\.recent_received_files\)/);
 assert.equal((client.match(/await fetch\(here/g)||[]).length,1,"render both sections from one owner-only request");
 assert.match(client,/not proof the files were sent or lost/);
 assert.doesNotMatch(client,/method:\s*["']POST|approve_batch|publish_post|send_email/);
 assert.match(home,/System health and file transfers/);
 assert.match(systemHealth,/data-ewm-private-transfer-register/);
 assert.match(api,/await loadPrivateStudioPolicy\(env\.EWM_MEDIA\)/);
});
privateStudioTest(test,"Protected source catalogue remains bounded",()=>{
 assert.ok(RECENT_HELD_STUDIO_CANDIDATES.length<=200);
});
