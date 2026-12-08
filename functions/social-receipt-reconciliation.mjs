const WORK_ROOT="social/work-schedule-receipts/v1/";
const READBACK_ROOT="social/provider-schedule-readbacks/v1/";
const HASH=/^[a-f0-9]{64}$/;
const sha256=async value=>{
 const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
};
const hostAllowed=(value,provider)=>{
 try{
  const u=new URL(value);
  if(u.protocol!=="https:"||u.username||u.password)return false;
  const hosts={native:["business.facebook.com","facebook.com","instagram.com","meta.com"],
   socialchamp:["socialchamp.com","socialchamp.io"],metricool:["metricool.com"],buffer:["buffer.com"]}[provider]||[];
  return hosts.some(host=>u.hostname===host||u.hostname.endsWith("."+host));
 }catch{return false;}
};
const safeJson=async object=>{
 if(!object)return null;
 try{return await object.json();}catch{return null;}
};
const sameItem=(row,batchId,item)=>row&&row.batch_id===batchId&&row.item_id===item.item_id&&
 row.action_key===item.action_key&&row.item_sha256===item.item_sha256&&row.platform===item.platform;
export const verifiedDatabaseRow=row=>row?.evidence_class==="provider_readback_verified"&&
 typeof row.verified_at==="string"&&row.verified_at.length>5&&
 Number.isFinite(Date.parse(row.verified_at))&&
 typeof row.provider_post_id==="string"&&row.provider_post_id.length>0&&
 typeof row.provider==="string"&&row.provider.length>0&&
 ["scheduled","published"].includes(String(row.reported_state||""));
const latestValidUiReadback=async(envelope,batchId,item,receipt)=>{
 if(!envelope||envelope.schema!=="ewm-social-provider-readbacks-v1"||
    envelope.batch_id!==batchId||envelope.item_id!==item.item_id||
    envelope.action_key!==item.action_key||envelope.item_sha256!==item.item_sha256||
    !Array.isArray(envelope.observations))return null;
 const valid=[];
 for(const x of envelope.observations){
  // The first Production writer stored the signature and all exact-match fields
  // but omitted the observation schema field. Accept only that signed legacy
  // shape, while requiring the explicit schema on every new observation.
  const legacy=x?.schema===undefined;
  if(!x||(!legacy&&x.schema!=="ewm-social-provider-readback-v1")||
   x.batch_id!==batchId||x.item_id!==item.item_id||x.action_key!==item.action_key||
   x.item_sha256!==item.item_sha256||x.platform!==item.platform||
   x.provider!==receipt?.provider||x.provider_state!=="scheduled"||
   x.scheduled_at!==item.publish_at||x.observed_text_sha256!==item.text_sha256||
   x.evidence_class!=="owner_authenticated_provider_ui_readback"||
   typeof x.checked_at!=="string"||!Number.isFinite(Date.parse(x.checked_at))||
   !hostAllowed(x.provider_url,x.provider)||!HASH.test(String(x.signature||"")))continue;
  const signatureBase={
   batch_id:x.batch_id,item_id:x.item_id,action_key:x.action_key,item_sha256:x.item_sha256,
   platform:x.platform,provider:x.provider,provider_url:x.provider_url,provider_state:x.provider_state,
   scheduled_at:x.scheduled_at,observed_text_sha256:x.observed_text_sha256,
   evidence_class:x.evidence_class,provider_id_visible:x.provider_id_visible,
   provider_id_verified:x.provider_id_verified,provider_post_id:x.provider_post_id
  };
  const signedValue=legacy?signatureBase:{schema:"ewm-social-provider-readback-v1",...signatureBase};
  if(x.signature===await sha256(JSON.stringify(signedValue)))valid.push(x);
 }
 valid.sort((a,b)=>Date.parse(b.checked_at)-Date.parse(a.checked_at));
 return valid[0]||null;
};

export const socialProviderReadbackKey=(batchId,itemId)=>
 READBACK_ROOT+encodeURIComponent(batchId)+"/"+encodeURIComponent(itemId)+".json";

export async function readSocialReceiptEvidence(storage,batchId,item,databaseRow=null){
 let receipt=null,envelope=null;
 if(storage?.get){
  const [raw,readback]=await Promise.all([
   storage.get(WORK_ROOT+item.action_key+".json"),
   storage.get(socialProviderReadbackKey(batchId,item.item_id))
  ]);
  const candidate=await safeJson(raw);
  if(sameItem(candidate,batchId,item)&&["scheduled","published","held","failed"].includes(candidate.outcome))
   receipt=candidate;
  envelope=await safeJson(readback);
 }
 const d1=databaseRow&&String(databaseRow.batch_id)===batchId&&
  String(databaseRow.item_id)===String(item.item_id)&&verifiedDatabaseRow(databaseRow)?databaseRow:null;
 const uiReadback=await latestValidUiReadback(envelope,batchId,item,receipt);
 const d1Schedule=!!d1&&["scheduled","published"].includes(String(d1.reported_state||""));
 const uiSchedule=!!uiReadback;
 const providerScheduleConfirmed=d1Schedule||uiSchedule;
 const providerPublicationConfirmed=!!d1&&String(d1.reported_state)==="published";
 const providerIdVerified=!!(d1?.provider_post_id||
  (uiReadback?.provider_id_verified===true&&uiReadback?.provider_post_id));
 const verifiedId=d1?.provider_post_id||
  (uiReadback?.provider_id_verified===true?uiReadback.provider_post_id:null)||null;
 const ownerId=receipt?.provider_post_id||null;
 const ownerIdStatus=!ownerId?"not_supplied":!verifiedId?"owner_reported_id_unverified":
  ownerId===verifiedId?"provider_verified_match":"owner_reported_id_mismatch";
 return {
  receipt,provider_readback:uiReadback,
  status:{
   schedule_status:providerScheduleConfirmed?"provider_confirmed":"reported_unverified",
   provider_schedule_confirmed:providerScheduleConfirmed,
   schedule_evidence_source:d1Schedule?"verified_provider_receipt":uiSchedule?"owner_authenticated_provider_ui_readback":null,
   schedule_verified_at:d1Schedule?d1.verified_at:(uiReadback?.checked_at||null),
   identifier_status:providerIdVerified?"provider_id_verified":ownerId?"owner_reported_id_unverified":"not_supplied",
   provider_identifier_verified:providerIdVerified,
   owner_reported_id_status:ownerIdStatus,
   owner_reported_provider_post_id:ownerId,
   provider_verified_post_id:verifiedId,
   publication_status:providerPublicationConfirmed?"provider_confirmed":
    receipt?.outcome==="published"?"reported_unverified":"not_confirmed",
   publication_confirmed:providerPublicationConfirmed,
   publication_verified_at:providerPublicationConfirmed?d1.verified_at:null
  }
 };
}

export function summarizeSocialReceiptEvidence(posts,now=new Date()){
 const unique=new Map();
 for(const post of posts||[]){
  const receipt=post.receipt||post.work_receipt||(post.outcome?post:null);
  const hasVerifiedEvidence=post.provider_schedule_confirmed===true||
   post.status?.provider_schedule_confirmed===true||
   post.provider_identifier_verified===true||post.status?.provider_identifier_verified===true;
  if(!receipt&&!hasVerifiedEvidence)continue;
  const key=String(post.batch_id||receipt?.batch_id||"")+"|"+
   String(post.item_id||receipt?.item_id||"");
  if(!key||key==="|")continue;
  if(!unique.has(key))unique.set(key,post);
 }
 const rows=[...unique.values()];
 const receiptRows=rows.filter(x=>x.receipt||x.work_receipt||x.outcome);
 const scheduled=rows.filter(x=>{
  const r=x.receipt||x.work_receipt||x;
  return ["scheduled","published"].includes(String(r?.outcome||""))||
   x.provider_schedule_confirmed===true||x.status?.provider_schedule_confirmed===true;
 });
 const confirmed=scheduled.filter(x=>x.provider_schedule_confirmed===true||
  x.status?.provider_schedule_confirmed===true);
 const idVerified=rows.filter(x=>x.provider_identifier_verified===true||
  x.status?.provider_identifier_verified===true);
 const published=rows.filter(x=>x.publication_confirmed===true||
  x.status?.publication_confirmed===true);
 const ownerIds=rows.filter(x=>{
  const s=x.status||x;
  return ["owner_reported_id_unverified","owner_reported_id_mismatch"].includes(s.owner_reported_id_status||s.identifier_status);
 });
 const idsMissing=rows.filter(x=>{
  const s=x.status||x;
  return s.provider_identifier_verified!==true&&
   (s.owner_reported_id_status==="not_supplied"||s.identifier_status==="not_supplied");
 });
 const scheduleDueUnconfirmed=scheduled.filter(x=>{
  const s=x.status||x,r=x.receipt||x.work_receipt||x;
  const time=Date.parse(x.scheduled_at||r?.scheduled_at||"");
  return Number.isFinite(time)&&time<=now.getTime()&&s.publication_confirmed!==true;
 });
 return {
  verified:true,source:"production_work_receipts_plus_provider_readback_records",
  observed_at:now.toISOString(),
  raw_receipt_records:receiptRows.length,
  unique_scheduled_posts:scheduled.length,
  provider_confirmed_schedules:confirmed.length,
  schedules_awaiting_provider_readback:Math.max(0,scheduled.length-confirmed.length),
  provider_ids_verified:idVerified.length,
  owner_reported_ids_unverified:ownerIds.length,
  provider_ids_not_supplied:idsMissing.length,
  publications_confirmed:published.length,
  schedules_past_time_without_publication_confirmation:scheduleDueUnconfirmed.length,
  published_reports_unverified:rows.filter(x=>{
   const r=x.receipt||x.work_receipt;
   const s=x.status||x;
   return r?.outcome==="published"&&s.publication_confirmed!==true;
  }).length
 };
}

export async function loadSocialReceiptReconciliation(db,storage,{batchLimit=50}={}){
 if(!db||!storage?.get)throw new Error("Social receipt sources are unavailable.");
 const limit=Math.max(1,Math.min(100,Math.floor(Number(batchLimit)||50)));
 const [batchResult,providerResult]=await Promise.all([
  db.prepare("SELECT id,status,manifest_json,manifest_sha256,approved_at,created_at FROM social_batches "+
   "WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') "+
   "OR EXISTS(SELECT 1 FROM social_provider_receipts r WHERE r.batch_id=social_batches.id) "+
   "ORDER BY created_at DESC LIMIT ?").bind(limit).all(),
  db.prepare("SELECT batch_id,item_id,provider,provider_post_id,reported_state,evidence_class,verified_at,reported_at "+
   "FROM social_provider_receipts ORDER BY reported_at DESC LIMIT 500").all()
 ]);
 if(batchResult.success===false||providerResult.success===false)throw new Error("Social receipt source could not be read.");
 const providerMap=new Map();
 for(const row of providerResult.results||[]){
  const key=String(row.batch_id)+"|"+String(row.item_id);
  if(verifiedDatabaseRow(row)&&!providerMap.has(key))providerMap.set(key,row);
 }
 const posts=[];
 for(const batch of batchResult.results||[]){
  const raw=String(batch.manifest_json||"");
  if(!HASH.test(String(batch.manifest_sha256||""))||await sha256(raw)!==batch.manifest_sha256)continue;
  let manifest;try{manifest=JSON.parse(raw);}catch{continue;}
  if(manifest?.schema!=="ewm-social-batch-v1"||manifest.batch_id!==batch.id||!Array.isArray(manifest.items))continue;
  for(const item of manifest.items.slice(0,10)){
   if(!item||!HASH.test(String(item.action_key||""))||!HASH.test(String(item.item_sha256||""))||
      !item.item_id||typeof item.platform!=="string"||!item.text_sha256||!item.publish_at)continue;
   const databaseRow=providerMap.get(String(batch.id)+"|"+String(item.item_id))||null;
   const evidence=await readSocialReceiptEvidence(storage,String(batch.id),item,databaseRow);
   if(!evidence.receipt&&!databaseRow)continue;
   posts.push({batch_id:String(batch.id),item_id:String(item.item_id),action_key:item.action_key,
    item_sha256:item.item_sha256,platform:item.platform,title:String(item.title||item.concept||"Finished post").slice(0,180),
    scheduled_at:item.publish_at,receipt:evidence.receipt,provider:evidence.receipt?.provider||databaseRow?.provider||null,
    ...evidence.status});
  }
 }
 const deduped=new Map();
 for(const post of posts)if(!deduped.has(post.batch_id+"|"+post.item_id))deduped.set(post.batch_id+"|"+post.item_id,post);
 const unique=[...deduped.values()];
 return {summary:summarizeSocialReceiptEvidence(unique),posts:unique,
  truncated:(batchResult.results||[]).length>=limit||(providerResult.results||[]).length>=500};
}
