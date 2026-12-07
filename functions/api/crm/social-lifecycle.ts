// Owner-only, read-only canonical status for producer -> approval -> posting.
// The production database owns approvals; private Work receipts are reports,
// not provider confirmations. No provider polling or external posting here.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {sha256} from "../../social-content-policy.mjs";
import {classifySocialPublishingItem,socialPublishingSummary} from "../../social-lifecycle-policy.mjs";
import {planSocialExecution} from "../../social-execution-controller.mjs";
import {inspectSavedFacebookLink} from "../../meta-caption-policy.mjs";
import {loadSocialReceiptReconciliation} from "../../social-receipt-reconciliation.mjs";
type E=Env&{DB:D1Database;EWM_MEDIA?:R2Bucket};
const JSON_HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:JSON_HEADERS});
const HASH=/^[a-f0-9]{64}$/;
const BASE="social/work-schedule-receipts/v1/";
const idKey=(batch:string,item:string)=>batch+"|"+item;
const safeStatus=(value:unknown)=>String(value||"").slice(0,80);
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 if(!env.DB)return json({error:"CRM database not connected."},503);
 try{
  const [batchRows,providerRows,sourceRows]=await Promise.all([
   env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256,approved_at,created_at "+
    "FROM social_batches ORDER BY created_at DESC LIMIT 24").all<any>(),
   env.DB.prepare("SELECT batch_id,item_id,provider,provider_post_id,reported_state,"+
    "evidence_class,verified_at,reported_at FROM social_provider_receipts "+
    "ORDER BY reported_at DESC LIMIT 120").all<any>(),
   env.DB.prepare("SELECT stage,COUNT(*) AS n FROM ewm_social_production_queue "+
    "WHERE active=1 GROUP BY stage LIMIT 24").all<any>()
  ]);
  if(batchRows.success===false||providerRows.success===false||sourceRows.success===false)
   return json({error:"Could not read current social source records."},503);
  const receiptReconciliation=env.EWM_MEDIA?
   await loadSocialReceiptReconciliation(env.DB,env.EWM_MEDIA,{batchLimit:50}):null;
  const canonicalPosts=new Map((receiptReconciliation?.posts||[])
   .map((x:any)=>[idKey(String(x.batch_id),String(x.item_id)),x]));
  const receipts=new Map<string,any>();
  for(const r of providerRows.results||[]){
   const key=idKey(String(r.batch_id),String(r.item_id));
   if(!receipts.has(key))receipts.set(key,r);
  }
  const posts:any[]=[],issues:any[]=[],batches:any[]=[];
  let checked=0;
  for(const b of batchRows.results||[]){
   if(!HASH.test(String(b.manifest_sha256||""))||
    await sha256(String(b.manifest_json||""))!==b.manifest_sha256){
    issues.push({batch_id:b.id,issue:"immutable_batch_fingerprint_invalid"});
    continue;
   }
   let m:any;
   try{m=JSON.parse(b.manifest_json);}catch{issues.push({batch_id:b.id,issue:"invalid_manifest"});continue;}
   if(m?.schema!=="ewm-social-batch-v1"||m.batch_id!==b.id||
     !Array.isArray(m.items)||m.items.length<1||m.items.length>10){
    issues.push({batch_id:b.id,issue:"invalid_batch_structure"});continue;
   }
   const batchStatus=safeStatus(b.status);
   batches.push({id:b.id,status:batchStatus,approved_at:b.approved_at||null,
    title:String(m.items[0]?.concept||m.items[0]?.title||"Finished post").slice(0,160),
    platforms:m.items.map((x:any)=>x.platform),platform_count:m.items.length});
   for(const item of m.items){
    if(!item||typeof item!=="object"||!HASH.test(String(item.action_key||""))||
      !HASH.test(String(item.item_sha256||""))||
      !HASH.test(String(item.asset_sha256||""))){
      issues.push({batch_id:b.id,issue:"invalid_item_identity"});continue;
    }
    const {item_sha256,action_key,...snapshot}=item;
    if(await sha256(JSON.stringify(snapshot))!==item_sha256||
       action_key!==await sha256("ewm-social-action-v1:"+b.id+":"+item.item_id+":"+item_sha256)){
      issues.push({batch_id:b.id,issue:"item_fingerprint_invalid"});continue;
    }
    let workReceipt:any=null;
    // Bounded read-only R2 head, with exact immutable identity; its status is
    // always "reported", even if the Work JSON says published.
    if(env.EWM_MEDIA&&checked<72){
      checked++;
      try{
       const obj=await env.EWM_MEDIA.head(BASE+action_key+".json");
       const meta=obj?.customMetadata||{};
       if(obj&&meta.batch_id===b.id&&meta.item_id===item.item_id&&
        ["scheduled","published","held","failed"].includes(meta.outcome))
        workReceipt={outcome:meta.outcome,provider:meta.provider||null,
         evidence_class:meta.evidence_class==="connected_scheduler_reported_unverified"?
          "connected_scheduler_reported_unverified":"work_reported_unverified",
         awaiting_provider_id:meta.awaiting_provider_id==="true"};
      }catch{issues.push({batch_id:b.id,item_id:item.item_id,issue:"private_work_receipt_unavailable"});}
    }
    const savedProviderReceipt=receipts.get(idKey(b.id,item.item_id))||null;
    const canonical=canonicalPosts.get(idKey(b.id,item.item_id))||null;
    const providerReceipt=canonical?.provider_schedule_confirmed?{
     provider:canonical.provider,provider_post_id:canonical.provider_verified_post_id||null,
     reported_state:canonical.publication_confirmed?"published":"scheduled",
     evidence_class:canonical.schedule_evidence_source==="owner_authenticated_provider_ui_readback"?
      "provider_ui_readback_verified":"provider_readback_verified",
     verified_at:canonical.schedule_verified_at
    }:savedProviderReceipt;
    const state=classifySocialPublishingItem({batchStatus,workReceipt,providerReceipt,
     publishAt:item.publish_at});
    const metaLink=inspectSavedFacebookLink(item);
    posts.push({batch_id:b.id,item_id:item.item_id,action_key,platform:item.platform,
     facebook_public_link:metaLink.has_external_link,
     facebook_link_month:metaLink.link_month,
     facebook_link_campaign_requested:metaLink.slot_requested,
     title:String(item.title||item.concept||"Finished post").slice(0,180),
     concept:String(item.concept||"").slice(0,180),
     media_type:item.media_type,asset_sha256:item.asset_sha256,
     publish_at:item.publish_at,approved_at:b.approved_at||null,
     provider:canonical?.provider||providerReceipt?.provider||workReceipt?.provider||null,
     provider_post_id:canonical?.provider_verified_post_id||providerReceipt?.provider_post_id||null,
     owner_reported_provider_post_id:canonical?.owner_reported_provider_post_id||null,
     identifier_status:canonical?.identifier_status||"not_supplied",
     provider_schedule_confirmed:canonical?.provider_schedule_confirmed===true,
     publication_status:canonical?.publication_status||"not_confirmed",
     awaiting_provider_id:workReceipt?.awaiting_provider_id||false,
     evidence_class:providerReceipt?.evidence_class||workReceipt?.evidence_class||null,
     ...state});
   }
  }
  const production=Object.fromEntries((sourceRows.results||[])
   .map((x:any)=>[safeStatus(x.stage),Number(x.n||0)]));
  return json({schema:"ewm-social-lifecycle-v1",observed_at:new Date().toISOString(),
   source:"production_d1_work_receipts_and_provider_readback_records",
   provider_live_poll_performed:false,automatic_provider_posting_available:false,
   summary:socialPublishingSummary(posts),receipt_reconciliation:receiptReconciliation?.summary||{
    verified:false,raw_receipt_records:null,unique_scheduled_posts:null,
    provider_confirmed_schedules:null,provider_ids_verified:null,
    owner_reported_ids_unverified:null,provider_ids_not_supplied:null,publications_confirmed:null,
    schedules_past_time_without_publication_confirmation:null,published_reports_unverified:null
   },execution:planSocialExecution(posts),production,posts,batches,
   issues:issues.slice(0,30),truncated:(batchRows.results||[]).length===24||
    (providerRows.results||[]).length===120,
   instructions:{approval:"/crm/work/?job=batch%3Asocial",
    scheduling:"/crm/social/#view=work",
    policy:"Owner-approved posts are immutable. A provider schedule check confirms scheduling only, not publication. Do not create duplicate schedules."}});
 }catch{
  return json({error:"Social lifecycle could not be reconciled. Existing approvals and schedules were not changed."},503);
 }
};

