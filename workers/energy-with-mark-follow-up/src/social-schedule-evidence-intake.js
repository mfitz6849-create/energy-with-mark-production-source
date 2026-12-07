// Validate exact scheduling results produced by the connected ChatGPT
// publisher. Input came from a private email transfer: NEVER call it
// independent provider verification, never grant approval or post content.
import {sha256} from "../../../functions/social-content-policy.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX=/^[0-9a-f]{64}$/;
const PROVIDERS={
 metricool:["metricool.com"],buffer:["buffer.com"],
 socialchamp:["socialchamp.com","socialchamp.io"],
 native:["facebook.com","instagram.com","tiktok.com","youtube.com","youtu.be","linkedin.com"]
};
const keyFor=x=>"social/work-schedule-receipts/v1/"+x.action_key+".json";
const allowedUrl=(url,provider)=>{
 try{
  const u=new URL(url);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&
   (PROVIDERS[provider]||[]).some(host=>u.hostname===host||u.hostname.endsWith("."+host));
 }catch{return false}
};
export function checkSocialScheduleEnvelope(value,now=new Date()){
 const v=value||{};
 if(v.schema!=="ewm-social-schedule-receipt-v1"||!UUID.test(String(v.batch_id||""))||
    !UUID.test(String(v.item_id||""))||!HEX.test(String(v.item_sha256||""))||
    !HEX.test(String(v.action_key||""))||!["scheduled","published"].includes(v.outcome)||
    !["facebook","instagram","tiktok","youtube"].includes(v.platform)||
    !Object.hasOwn(PROVIDERS,String(v.provider||""))||
    !allowedUrl(v.provider_url,v.provider)||typeof v.provider_url!=="string"||
    v.provider_url.length>1500||
    typeof v.provider_post_id!=="string"||v.provider_post_id.length<1||v.provider_post_id.length>180||
    !/^[A-Za-z0-9_.:-]{1,180}$/.test(v.provider_post_id)||
    !Number.isFinite(Date.parse(v.scheduled_at))||
    !Number.isFinite(Date.parse(v.checked_at))||
    Date.parse(v.checked_at)>now.getTime()+300000||
    Date.parse(v.checked_at)<now.getTime()-14*86400000)
  return {ok:false,reason:"schedule_receipt_schema_invalid"};
 if(v.outcome==="published"&&!["native","metricool"].includes(v.provider))
  return {ok:false,reason:"publication_requires_public_source_check"};
 // No provider scheduling or publication action occurs here.
 return {ok:true,record:v};
}
const failure=async(env,id,reason)=>{
 await env.DB.prepare("UPDATE ewm_internal_transfer_receipts SET reason=? "+
  "WHERE transfer_id=? AND kind='social_schedule_receipt' AND state='held'")
  .bind(reason,id).run();
};
export async function runSocialScheduleEvidenceIntake(env,now=new Date()){
 if(!env?.DB||!env?.EWM_MEDIA)return {status:"storage_unavailable",processed:0,stored:0};
 if(env.EWM_WORKER_PREVIEW==="isolated"||env.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",processed:0,stored:0};
 const pending=await env.DB.prepare("SELECT transfer_id,source_id,held_payload "+
  "FROM ewm_internal_transfer_receipts WHERE kind='social_schedule_receipt' "+
  "AND state='held' AND reason='requires_normal_workflow_validation' "+
  "ORDER BY received_at ASC LIMIT 6").all();
 if(pending.success===false)return {status:"source_read_failed",processed:0,stored:0};
 let stored=0,rejected=0,duplicate=0;
 for(const row of pending.results||[]){
  const id=row.transfer_id;
  let evidence;try{evidence=JSON.parse(row.held_payload||"null");}catch{}
  const check=checkSocialScheduleEnvelope(evidence,now);
  if(!check.ok){await failure(env,id,check.reason);rejected++;continue;}
  const v=check.record;
  const batch=await env.DB.prepare("SELECT status,manifest_json,manifest_sha256 FROM social_batches "+
   "WHERE id=? LIMIT 1").bind(v.batch_id).first();
  if(!batch||!["approved_pending_handoff","handoff_pending","reported_unverified"].includes(batch.status)||
    await sha256(batch.manifest_json)!==batch.manifest_sha256){
   await failure(env,id,"owner_approval_or_manifest_unverified");rejected++;continue;
  }
  let manifest;try{manifest=JSON.parse(batch.manifest_json);}catch{}
  if(manifest?.schema!=="ewm-social-batch-v1"||manifest.batch_id!==v.batch_id||
    !Array.isArray(manifest.items)){
   await failure(env,id,"approved_batch_invalid");rejected++;continue;
  }
  const item=manifest.items.find(x=>x.item_id===v.item_id);
  if(!item||item.item_sha256!==v.item_sha256||item.action_key!==v.action_key||
     item.platform!==v.platform||item.studio_source_id!==row.source_id||
     Date.parse(item.publish_at)!==Date.parse(v.scheduled_at)){
   await failure(env,id,"approved_item_or_scheduled_time_mismatch");rejected++;continue;
  }
  const {item_sha256,action_key,...snapshot}=item;
  if(await sha256(JSON.stringify(snapshot))!==item_sha256||
    action_key!==await sha256("ewm-social-action-v1:"+v.batch_id+":"+v.item_id+":"+item_sha256)){
   await failure(env,id,"approved_item_fingerprint_invalid");rejected++;continue;
  }
  const key=keyFor(v),existing=await env.EWM_MEDIA.head(key);
  if(existing){
   await failure(env,id,"schedule_receipt_already_registered");duplicate++;continue;
  }
  const record={
   schema:"ewm-social-work-receipt-v1",source_schema:v.schema,
   batch_id:v.batch_id,item_id:v.item_id,item_sha256:v.item_sha256,
   action_key:v.action_key,platform:v.platform,provider:v.provider,
   provider_post_id:v.provider_post_id,provider_url:v.provider_url,
   outcome:v.outcome,scheduled_at:item.publish_at,checked_at:v.checked_at,
   stored_at:now.toISOString(),
   evidence_class:"connected_scheduler_reported_unverified",
   provider_verified:false,awaiting_provider_id:false,
   next_action:"Independently confirm the real provider schedule/public post; do not schedule again."};
  await env.EWM_MEDIA.put(key,JSON.stringify(record),{
   httpMetadata:{contentType:"application/json"},
   customMetadata:{outcome:v.outcome,provider:v.provider,batch_id:v.batch_id,item_id:v.item_id,
    awaiting_provider_id:"false",evidence_class:"connected_scheduler_reported_unverified",
    provider_post_id:v.provider_post_id,checked_at:v.checked_at}});
  const readback=await env.EWM_MEDIA.head(key);
  if(!readback||readback.customMetadata?.batch_id!==v.batch_id||
    readback.customMetadata?.item_id!==v.item_id||
    readback.customMetadata?.outcome!==v.outcome){
    await failure(env,id,"schedule_receipt_storage_unconfirmed");rejected++;continue;
  }
  await failure(env,id,"schedule_receipt_stored_unverified");stored++;
 }
 return {status:"schedule_evidence_reconciled_without_publication",
  processed:(pending.results||[]).length,stored,rejected,duplicate,
  scheduled_by_worker:0,provider_verified_by_worker:0};
}
