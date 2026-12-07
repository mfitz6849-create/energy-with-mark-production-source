import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
 normalizeWorkReceiptFile,validateReceiptSchedule,melbourneTime,providerForUrl
} from "../../functions/social-work-receipt-normalize.mjs";

const original={
 schema:"energy-with-mark-publishing-receipts-v1",
 batch_id:"58e38339-a62f-4443-a5b3-126800000002",
 verification_time_utc:"2026-11-06T11:48:32Z",
 items:[
  {
   batch_id:"58e38339-a62f-4443-a5b3-126800000002",
   item_id:"58e38339-a62f-4443-a5b3-126800000003",
   item_sha256:"639864310f3d033c65c96fe74cf98f29d4f2f7f96c25312e0473d8d23ac86534",
   action_key:"4cd0f88b352fd9bd6b3375beba1fde03dda5aa7fda338ab94e19256e1b456f8c",
   platform:"facebook",scheduled_melbourne_date_time:"2026-11-20T09:30:00",
   provider_post_id:null,native_schedule_page_url:"https://app.socialchamp.com/publish/queue",
   outcome:"scheduled",verification_time_utc:"2026-11-06T11:48:32Z",
   asset_sha256_verified:"39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d"
  },
  {
   batch_id:"58e38339-a62f-4443-a5b3-126800000002",
   item_id:"58e38339-a62f-4443-a5b3-126800000004",
   item_sha256:"9a2960412d6c7c843d65c51fef9f7555527e2783821cfe55687f2715848e08b0",
   action_key:"7fcca37584330ee725caf45a49e82f461250243cbd3918e58b665b71a69ddb11",
   platform:"instagram",scheduled_melbourne_date_time:"2026-11-20T10:00:00",
   provider_post_id:null,native_schedule_page_url:"https://app.socialchamp.com/publish/queue",
   outcome:"scheduled",verification_time_utc:"2026-11-06T11:48:32Z",
   asset_sha256_verified:"39ff5c53767fb9a055de4bba17b74dd378e72469406cc591fdc0e6aeee8e0a5d"
  }
 ]
};
test("The original rejected Work JSON is accepted unchanged as two provisional Social Champ schedules",()=>{
 const parsed=normalizeWorkReceiptFile(original);
 assert.equal(parsed.ok,true,parsed.error);
 assert.equal(parsed.receipts.length,2);
 assert.deepEqual(parsed.receipts.map(x=>x.platform),["facebook","instagram"]);
 for(const r of parsed.receipts){
  assert.equal(r.provider,"socialchamp");
  assert.equal(r.provider_post_id,null);
  assert.equal(r.provider_url,"https://app.socialchamp.com/publish/queue");
  assert.equal(r.outcome,"scheduled");
  assert.equal(r.checked_at,"2026-11-06T11:48:32Z");
  assert.equal(r.source_asset_sha256,original.items[0].asset_sha256_verified);
 }
 assert.equal(validateReceiptSchedule(parsed.receipts[0],{publish_at:"2026-11-20T09:30:00+11:00"}).ok,true);
 assert.equal(validateReceiptSchedule(parsed.receipts[1],{publish_at:"2026-11-20T10:00:00+11:00"}).ok,true);
});
test("The exact Social Champ queue URL remains valid even if the URL API cannot parse it",()=>{
 const previousURL=globalThis.URL;
 try{
  // Cloudflare/Pages runtime inconsistency must never discard this exact
  // trusted queue receipt merely because URL object construction fails.
  globalThis.URL=undefined;
  const normalized=normalizeWorkReceiptFile(original);
  assert.equal(normalized.ok,true,normalized.error);
  assert.equal(normalized.receipts.length,2);
  assert.equal(providerForUrl("https://app.socialchamp.com/publish/queue"),"socialchamp");
  assert.equal(providerForUrl("https://app.socialchamp.com.evil.test/publish/queue"),null);
 }finally{
  globalThis.URL=previousURL;
 }
});
test("Melbourne scheduling time mismatches are rejected and daylight savings handled",()=>{
 const parsed=normalizeWorkReceiptFile(original);
 assert.equal(melbourneTime("2026-11-20T09:30:00+11:00"),"2026-11-20T09:30:00");
 assert.equal(validateReceiptSchedule(parsed.receipts[0],{publish_at:"2026-11-20T10:00:00+11:00"}).ok,false);
 assert.equal(melbourneTime("2026-07-20T09:30:00+10:00"),"2026-07-20T09:30:00");
});
test("Provider cannot be invented from an unrelated URL or claimed published without an actual ID",()=>{
 assert.equal(providerForUrl("https://app.socialchamp.com/publish/queue"),"socialchamp");
 assert.equal(providerForUrl("https://attacker.com/redirect?url=app.socialchamp.com"),null);
 assert.equal(providerForUrl("http://app.socialchamp.com/publish/queue"),null);
 assert.equal(providerForUrl("https://app.socialchamp.com.evil.example/publish/queue"),null);
 let modified=structuredClone(original);
 modified.items[0].native_schedule_page_url="https://example.com/";
 assert.match(normalizeWorkReceiptFile(modified).error,/could not be matched to the selected provider/);
 modified=structuredClone(original);modified.items[0].outcome="published";
 assert.match(normalizeWorkReceiptFile(modified).error,/requires its individual post ID/);
});
test("Existing CRM schema also remains accepted, including a scheduled Social Champ entry without provider ID",()=>{
 const simple={schema:"ewm-social-work-receipts-v1",receipts:[{
  batch_id:original.batch_id,item_id:original.items[0].item_id,
  item_sha256:original.items[0].item_sha256,action_key:original.items[0].action_key,
  platform:"facebook",provider:"socialchamp",provider_post_id:null,
  provider_url:"https://app.socialchamp.com/publish/queue",outcome:"scheduled",
  scheduled_at:"2026-11-20T09:30:00+11:00",checked_at:"2026-11-06T11:48:32Z"
 }]};
 const v=normalizeWorkReceiptFile(simple);
 assert.equal(v.ok,true,v.error);
 assert.equal(validateReceiptSchedule(v.receipts[0],{publish_at:"2026-11-20T09:30:00+11:00"}).ok,true);
 const invalid=normalizeWorkReceiptFile({schema:"other",items:[]});
 assert.match(invalid.error,/is not supported/);
});
test("Production route saves an exact R2 receipt, never fabricates provider ID or publication proof",()=>{
 const server=readFileSync(new URL("../../functions/api/crm/social-work-receipts.ts",import.meta.url),"utf8");
 const front=readFileSync(new URL("../../crm/social/direct-work-handoff.mjs",import.meta.url),"utf8");
 assert.match(server,/normalizeWorkReceiptFile\(body\)/);
 assert.match(server,/validateReceiptSchedule\(v,item\)/);
 assert.match(server,/v\.source_asset_sha256!==item\.asset_sha256/);
 assert.match(server,/awaiting_provider_id:waitingForId/);
 assert.match(server,/provider_verified:false/);
 assert.match(server,/await env\.EWM_MEDIA\.put/);
 assert.match(server,/if\(prior&&\["scheduled","published"\]\.includes\(prior\.outcome\)/);
 assert.match(front,/void loadStoredReceipts\(\)/);
 assert.match(front,/The Production endpoint validates both supported schemas/);
 assert.doesNotMatch(front,/Select a completed Work receipt JSON file/);
});
