import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadSocialReceiptReconciliation,summarizeSocialReceiptEvidence} from "../../functions/social-receipt-reconciliation.mjs";

const digest=async value=>{
 const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return Array.from(hash,x=>x.toString(16).padStart(2,"0")).join("");
};
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const item=(batch,n,platform,provider,providerId,scheduled,url)=>({
 item_id:uuid(n),action_key:String(n).padStart(64,"0"),item_sha256:"a".repeat(64),
 platform,title:"Verified community energy post "+n,publish_at:scheduled,
 text_sha256:"b".repeat(64),provider,provider_post_id:providerId,provider_url:url,
 outcome:"scheduled",scheduled_at:scheduled,checked_at:"2026-11-10T08:00:00.000Z",
 batch_id:batch
});
const object=json=>({json:async()=>json});

test("Receipt versions resolve to unique schedules while IDs and publication remain separate",async()=>{
 const batchA=uuid(100),batchB=uuid(200);
 const specs=[
  item(batchA,1,"facebook","native","owner-meta-fb-123","2026-11-18T09:30:00+11:00","https://business.facebook.com/latest/content_calendar/"),
  item(batchA,2,"instagram","native","owner-meta-ig-456","2026-11-19T11:15:00+11:00","https://business.facebook.com/latest/content_calendar/"),
  item(batchB,3,"facebook","socialchamp",null,"2026-11-20T09:30:00+11:00","https://app.socialchamp.com/publish/queue"),
  item(batchB,4,"instagram","socialchamp",null,"2026-11-20T10:00:00+11:00","https://app.socialchamp.com/publish/queue")
 ];
 const byAction=new Map(),byReadback=new Map(),batches=[];
 for(const batchId of [batchA,batchB]){
  const items=specs.filter(x=>x.batch_id===batchId).map(({batch_id,...x})=>x);
  const manifest={schema:"ewm-social-batch-v1",batch_id:batchId,items};
  const manifestText=JSON.stringify(manifest);
  batches.push({id:batchId,status:"reported_unverified",manifest_json:manifestText,
   manifest_sha256:await digest(manifestText),approved_at:"2026-11-01T00:00:00Z",created_at:"2026-11-01T00:00:00Z"});
 }
 for(const x of specs){
  const receipt={...x};
  byAction.set("social/work-schedule-receipts/v1/"+x.action_key+".json",receipt);
  const evidenceBase={batch_id:x.batch_id,
   item_id:x.item_id,action_key:x.action_key,item_sha256:x.item_sha256,platform:x.platform,
   provider:x.provider,provider_url:x.provider_url,provider_state:"scheduled",scheduled_at:x.scheduled_at,
   observed_text_sha256:x.text_sha256,evidence_class:"owner_authenticated_provider_ui_readback",
   provider_id_visible:false,provider_id_verified:false,provider_post_id:null};
  const legacy=x.item_id===uuid(1);
  const schema="ewm-social-provider-readback-v1";
  const signedValue=legacy?evidenceBase:{schema,...evidenceBase};
  const observation={...(legacy?{}:{schema}),...evidenceBase,
   signature:await digest(JSON.stringify(signedValue)),checked_at:"2026-11-10T08:30:00.000Z"};
  byReadback.set("social/provider-schedule-readbacks/v1/"+encodeURIComponent(x.batch_id)+"/"+
   encodeURIComponent(x.item_id)+".json",{schema:"ewm-social-provider-readbacks-v1",
   batch_id:x.batch_id,item_id:x.item_id,action_key:x.action_key,item_sha256:x.item_sha256,
   observations:[observation]});
 }
 const storage={get:async key=>{
  const value=key.startsWith("social/work-schedule-receipts/")?byAction.get(key):byReadback.get(key);
  return value?object(value):null;
 }};
 const db={prepare:sql=>({bind(){return this;},all:async()=>({results:sql.includes("SELECT batch_id,item_id")?[]:batches})})};
 const result=await loadSocialReceiptReconciliation(db,storage);
 assert.equal(result.summary.raw_receipt_records,4);
 assert.equal(result.summary.unique_scheduled_posts,4);
 assert.equal(result.summary.provider_confirmed_schedules,4);
 assert.equal(result.summary.schedules_awaiting_provider_readback,0);
 assert.equal(result.summary.provider_ids_verified,0);
 assert.equal(result.summary.owner_reported_ids_unverified,2);
 assert.equal(result.summary.provider_ids_not_supplied,2);
 assert.equal(result.summary.publications_confirmed,0);
 assert.equal(result.summary.published_reports_unverified,0);
 assert.ok(result.posts.every(x=>x.provider_schedule_confirmed&&x.publication_confirmed===false));
 const duplicateVersions=summarizeSocialReceiptEvidence([...result.posts,...result.posts]);
 assert.equal(duplicateVersions.raw_receipt_records,4);
 assert.equal(duplicateVersions.unique_scheduled_posts,4);
 assert.equal(duplicateVersions.provider_confirmed_schedules,4);
});

test("Invalid provider hosts or mismatched caption/time evidence cannot confirm a schedule",async()=>{
 const batch=uuid(301),x=item(batch,301,"facebook","native","owner-id","2026-11-18T09:30:00+11:00","https://business.facebook.com/latest/content_calendar/");
 const receipt={...x};
 const manifest={schema:"ewm-social-batch-v1",batch_id:batch,items:[((({batch_id,...rest})=>rest)(x))]};
 const badObservation={schema:"ewm-social-provider-readback-v1",batch_id:batch,item_id:x.item_id,
  action_key:x.action_key,item_sha256:x.item_sha256,platform:x.platform,provider:x.provider,
  provider_url:"https://example.invalid/calendar",provider_state:"scheduled",scheduled_at:"2026-11-18T10:30:00+11:00",
  observed_text_sha256:"c".repeat(64),evidence_class:"owner_authenticated_provider_ui_readback",
  checked_at:"2026-11-10T08:30:00.000Z"};
 const storage={get:async key=>{
  if(key.endsWith(x.action_key+".json"))return object(receipt);
  return object({schema:"ewm-social-provider-readbacks-v1",batch_id:batch,item_id:x.item_id,
   action_key:x.action_key,item_sha256:x.item_sha256,observations:[badObservation]});
 }};
 const evidence=await (await import("../../functions/social-receipt-reconciliation.mjs"))
  .readSocialReceiptEvidence(storage,batch,manifest.items[0]);
 assert.equal(evidence.status.provider_schedule_confirmed,false);
 assert.equal(evidence.status.provider_identifier_verified,false);
 assert.equal(evidence.status.publication_confirmed,false);
});

test("Legacy signed owner UI readbacks without an observation schema remain usable",async()=>{
 const batch=uuid(401),x=item(batch,401,"facebook","native","owner-id",
  "2026-11-18T09:30:00+11:00","https://business.facebook.com/latest/content_calendar/");
 const receipt={...x};
 const legacyBase={batch_id:x.batch_id,item_id:x.item_id,action_key:x.action_key,
  item_sha256:x.item_sha256,platform:x.platform,provider:x.provider,provider_url:x.provider_url,
  provider_state:"scheduled",scheduled_at:x.scheduled_at,observed_text_sha256:x.text_sha256,
  evidence_class:"owner_authenticated_provider_ui_readback",provider_id_visible:false,
  provider_id_verified:false,provider_post_id:null};
 const observation={...legacyBase,signature:await digest(JSON.stringify(legacyBase)),
  checked_at:"2026-11-10T08:30:00.000Z",checked_by:"mark@energywithmark.com.au"};
 const storage={get:async key=>key.endsWith(x.action_key+".json")?object(receipt):object({
  schema:"ewm-social-provider-readbacks-v1",batch_id:batch,item_id:x.item_id,
  action_key:x.action_key,item_sha256:x.item_sha256,observations:[observation]})};
 const evidence=await (await import("../../functions/social-receipt-reconciliation.mjs"))
  .readSocialReceiptEvidence(storage,batch,x);
 assert.equal(evidence.status.provider_schedule_confirmed,true);
 assert.equal(evidence.status.schedule_evidence_source,"owner_authenticated_provider_ui_readback");
 assert.equal(evidence.status.provider_identifier_verified,false);
 assert.equal(evidence.status.publication_confirmed,false);
});

test("Today and Business Manager share the canonical social receipt summary",()=>{
 const agent=readFileSync(new URL("../../functions/api/crm/agent-operations.ts",import.meta.url),"utf8");
 const policy=readFileSync(new URL("../../functions/ai-agent-policy.mjs",import.meta.url),"utf8");
 const business=readFileSync(new URL("../../functions/api/crm/business-overview.ts",import.meta.url),"utf8");
 const receiptApi=readFileSync(new URL("../../functions/api/crm/social-work-receipts.ts",import.meta.url),"utf8");
 const social=readFileSync(new URL("../../functions/api/crm/social-lifecycle.ts",import.meta.url),"utf8");
 const workUi=readFileSync(new URL("../../crm/social/direct-work-handoff.mjs",import.meta.url),"utf8");
 const socialHtml=readFileSync(new URL("../../crm/social/index.html",import.meta.url),"utf8");
 const businessHtml=readFileSync(new URL("../../crm/business/index.html",import.meta.url),"utf8");
 const businessUi=readFileSync(new URL("../../crm/business/business.mjs",import.meta.url),"utf8");
 const lifecycleUi=readFileSync(new URL("../../crm/shared/social-lifecycle-view.mjs",import.meta.url),"utf8");
 assert.match(agent,/loadSocialReceiptReconciliation\(env\.DB,env\.EWM_MEDIA/);
 assert.match(policy,/sources\?\.social_reconciliation/);
 assert.doesNotMatch(policy,/provider receipt\(s\) still unverified/);
 assert.match(business,/loadSocialReceiptReconciliation\(env\.DB,env\.EWM_MEDIA/);
 assert.match(business,/provider_confirmed_schedules/);
 assert.match(receiptApi,/ewm-social-provider-readback-v1/);
 assert.match(receiptApi,/const observationBase=\{schema:"ewm-social-provider-readback-v1"/);
 assert.match(receiptApi,/owner_authenticated_provider_ui_readback/);
 assert.match(receiptApi,/provider_id_verified:false/);
 assert.match(social,/provider_ui_readback_verified/);
 assert.match(workUi,/Record provider schedule check/);
 assert.match(socialHtml,/social-lifecycle-view\.mjs\?v=20261110-social-reconciliation1/);
 assert.match(socialHtml,/direct-work-handoff\.mjs\?v=20261110-social-reconciliation1/);
 assert.match(businessHtml,/business\.mjs\?v=20261110-social-reconciliation1/);
 for(const phrase of ["Raw receipt records","Unique scheduled posts","Schedules confirmed in provider",
  "Schedules awaiting provider check","Provider IDs checked","Owner-reported IDs not checked",
  "Provider IDs not supplied","Posts confirmed published","Publication reports not checked"])
  assert.ok(businessUi.includes(phrase),"Missing My Business social status: "+phrase);
 assert.match(lifecycleUi,/Published posts confirmed/);
});
