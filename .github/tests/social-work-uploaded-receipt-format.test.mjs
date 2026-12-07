import test from "node:test";
import assert from "node:assert/strict";
import {normalizeWorkReceiptFile,validateReceiptSchedule} from "../../functions/social-work-receipt-normalize.mjs";

// Exact shape of the user's 7 November uploaded receipt file, including its
// top-level Social Champ queue URL and +11:00 Melbourne offsets.
const uploaded={
 schema:"energy-with-mark-publishing-receipts-v1",
 batch_id:"58e38339-a62f-4443-a5b3-126800000002",
 verification_time_utc:"2026-11-06T11:48:32Z",
 provider:"Social Champ",
 native_schedule_page_url:"https://app.socialchamp.com/publish/queue",
 timezone_reference:"Social Champ timezone UTC+00:00; target times converted from Melbourne AEDT (UTC+11:00)",
 items:[
  {
   batch_id:"58e38339-a62f-4443-a5b3-126800000002",
   item_id:"58e38339-a62f-4443-a5b3-126800000003",
   item_sha256:"639864310f3d033c65c96fe74cf98f29d4f2f7f96c25312e0473d8d23ac86534",
   action_key:"4cd0f88b352fd9bd6b3375beba1fde03dda5aa7fda338ab94e19256e1b456f8c",
   platform:"facebook",
   account:"Mark Fitzpatrick - Renewable Energy Specialist Facebook Page",
   account_id:"1205946702606091",
   scheduled_melbourne_date_time:"2026-11-20T09:30:00+11:00",
   scheduled_provider_date_time_utc:"2026-11-19T22:30:00Z",
   provider_post_id:null,
   outcome:"scheduled",
   verification_time_utc:"2026-11-06T11:48:32Z",
   verification_method:"Social Champ Future queue card showed Scheduled for Nov 19, 2026 at 10:30 PM UTC, with the approved caption and media.",
   asset_sha256_verified:"39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d"
  },
  {
   batch_id:"58e38339-a62f-4443-a5b3-126800000002",
   item_id:"58e38339-a62f-4443-a5b3-126800000004",
   item_sha256:"9a2960412d6c7c843d65c51fef9f7555527e2783821cfe55687f2715848e08b0",
   action_key:"7fcca37584330ee725caf45a49e82f461250243cbd3918e58b665b71a69ddb11",
   platform:"instagram",
   account:"Mark Fitzpatrick @mark.fitzpatrick2026",
   scheduled_melbourne_date_time:"2026-11-20T10:00:00+11:00",
   scheduled_provider_date_time_utc:"2026-11-19T23:00:00Z",
   provider_post_id:null,
   outcome:"scheduled",
   verification_time_utc:"2026-11-06T11:48:32Z",
   verification_method:"Social Champ Future queue card showed Scheduled for Nov 19, 2026 at 11:00 PM UTC, with the approved caption and media.",
   asset_sha256_verified:"39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d"
  }
 ]
};
test("actual uploaded two-item file is accepted unchanged and normalised correctly",()=>{
 const p=normalizeWorkReceiptFile(uploaded);
 assert.equal(p.ok,true,p.error);
 assert.equal(p.receipts.length,2);
 assert.deepEqual(p.receipts.map(r=>r.provider),["socialchamp","socialchamp"]);
 assert.deepEqual(p.receipts.map(r=>r.scheduled_melbourne_date_time),[
  "2026-11-20T09:30:00","2026-11-20T10:00:00"]);
 assert.equal(p.receipts[0].provider_url,"https://app.socialchamp.com/publish/queue");
 assert.equal(p.receipts[1].provider_url,"https://app.socialchamp.com/publish/queue");
 for(const p1 of p.receipts){
  assert.equal(p1.provider_post_id,null);
  assert.equal(p1.outcome,"scheduled");
  assert.equal(p1.source_asset_sha256,"39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d");
 }
 assert.equal(validateReceiptSchedule(p.receipts[0],{publish_at:"2026-11-20T09:30:00+11:00"}).ok,true);
 assert.equal(validateReceiptSchedule(p.receipts[1],{publish_at:"2026-11-20T10:00:00+11:00"}).ok,true);
});
test("provider UTC time, Melbourne offset and schedule must agree",()=>{
 const offset=structuredClone(uploaded);
 offset.items[0].scheduled_melbourne_date_time="2026-11-20T09:30:00+10:00";
 assert.match(normalizeWorkReceiptFile(offset).error,/Melbourne scheduling time is invalid/);
 const utc=structuredClone(uploaded);
 utc.items[1].scheduled_provider_date_time_utc="2026-11-19T22:00:00Z";
 assert.match(normalizeWorkReceiptFile(utc).error,/provider UTC scheduling time disagrees/);
});
test("a shared queue URL must still have an authorised provider origin",()=>{
 const modified=structuredClone(uploaded);
 modified.native_schedule_page_url="https://app.socialchamp.com.evil.example/publish/queue";
 assert.equal(normalizeWorkReceiptFile(modified).ok,false);
 const modified2=structuredClone(uploaded);
 modified2.native_schedule_page_url="https://fake.example/schedule";
 assert.equal(normalizeWorkReceiptFile(modified2).ok,false);
});
