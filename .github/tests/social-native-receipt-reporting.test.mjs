import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normalizeNativeReceiptFile,nativeProvider,safeNativeProviderUrl,captionFingerprint}
 from "../../functions/social-native-receipt-policy.mjs";
const sha="9524900ef2b76e56bb6f0e6efa5d734e471f79e0cf73b1cd2207a11e8b9d2c1a";
const original={
 receipt_type:"energy_with_mark_direct_native_social_scheduling",receipt_version:1,
 evidence_checked_at_utc:"2026-11-13T19:56:31.323Z",timezone:"Australia/Melbourne",
 source_media:{source_id:"EWM_IMAGE_WORKSHOP_POWER_HOURS_20261111_V1",sha256:sha,bytes:1051812,format:"PNG"},
 receipts:[
  {status:"SCHEDULED",platform:"Facebook",account_id:"1205946702606091",scheduled_at:"2026-11-20T09:30:00+11:00",
   provider:"Meta Business Suite",provider_post_id:"2163822144229345",caption:"Workshop owners: check your hours",
   provider_confirmation_text:"You scheduled a post through Meta Business Suite",direct_url:null},
  {status:"SCHEDULED",platform:"Instagram",account_id:"17841449687375138",scheduled_at:"2026-11-20T10:00:00+11:00",
   provider:"Meta Business Suite",provider_post_id:"1506678998002301",caption:"Solar for a workshop?",
   provider_confirmation_text:"Your post is scheduled",direct_url:null}
 ]
};
test("original Workshop Power Hours native receipt is accepted with exact provider IDs and without CRM batch IDs",async()=>{
 const parsed=normalizeNativeReceiptFile(original);
 assert.equal(parsed.ok,true,parsed.error);
 assert.equal(parsed.records.length,2);
 assert.deepEqual(parsed.records.map(x=>x.id),[
  "native:meta|facebook|1205946702606091|2163822144229345",
  "native:meta|instagram|17841449687375138|1506678998002301"
 ]);
 for(const x of parsed.records){
  assert.equal(x.source_sha256,sha);
  assert.equal(x.reported_state,"scheduled");
  assert.equal(x.provider,"meta");
  assert.equal(x.evidence_class,"work_reported_native_ui_unverified");
  assert.equal(x.provider_url,null);
  assert.ok((await captionFingerprint(x.caption)).match(/^[a-f0-9]{64}$/));
 }
});
test("Melbourne DST mismatches and malformed identities are rejected",()=>{
 const wrongTime=structuredClone(original);
 wrongTime.receipts[0].scheduled_at="2026-11-20T09:30:00+10:00";
 assert.equal(normalizeNativeReceiptFile(wrongTime).ok,false);
 const badAccount=structuredClone(original);
 badAccount.receipts[0].account_id="../../bad";
 assert.equal(normalizeNativeReceiptFile(badAccount).ok,false);
 const duplicate=structuredClone(original);
 duplicate.receipts[1]={...duplicate.receipts[0]};
 assert.match(normalizeNativeReceiptFile(duplicate).error,/Duplicate/);
 const madeUpPub=structuredClone(original);
 madeUpPub.receipts[1].status="PUBLISHED";
 assert.match(normalizeNativeReceiptFile(madeUpPub).error,/public platform URL/);
});
test("Only provider-platform matching HTTPS URLs are accepted",()=>{
 assert.equal(nativeProvider("Meta Business Suite","facebook"),"meta");
 assert.equal(safeNativeProviderUrl("https://business.facebook.com/latest/planner","meta"),
  "https://business.facebook.com/latest/planner");
 assert.equal(safeNativeProviderUrl("https://business.facebook.com.evil.example/post","meta"),false);
 assert.equal(safeNativeProviderUrl("http://facebook.com/post","meta"),false);
 assert.equal(safeNativeProviderUrl("https://example.com/post","meta"),false);
});
test("Native importer and Today status never depend on CRM approval or perform a provider action",()=>{
 const endpoint=readFileSync(new URL("../../functions/api/crm/social-native-receipts.ts",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../../crm/social/direct-work-handoff.mjs",import.meta.url),"utf8");
 const today=readFileSync(new URL("../../crm/today/social-production-status.mjs",import.meta.url),"utf8");
 const migrate=readFileSync(new URL("../../migrations/0036_social_native_schedule_receipts.sql",import.meta.url),"utf8");
 assert.match(endpoint,/normalizeNativeReceiptFile/);
 assert.match(endpoint,/INSERT OR IGNORE INTO social_native_schedule_receipts/);
 assert.doesNotMatch(endpoint,/approvedItem|pending_owner_approval|publishToMeta|createPost/);
 assert.match(ui,/directNative\?nativeApi:receiptApi/);
 assert.match(today,/\/api\/crm\/social-native-receipts/);
 assert.doesNotMatch(today,/awaiting your approval|needs your approval/);
 assert.match(migrate,/UNIQUE\(provider,platform,account_id,provider_post_id\)/);
});
