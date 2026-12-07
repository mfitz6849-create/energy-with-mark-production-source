// Production owner-only receipt return for the single ZIP -> ChatGPT Work flow.
// Receipts are private R2 records, not invented provider confirmations.
// Existing D1 schema is unchanged; all scheduling evidence is marked unverified
// until a provider-side independent readback is obtained.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {sha256} from "../../social-content-policy.mjs";
import {normalizeWorkReceiptFile,validateReceiptSchedule,providerForUrl} from "../../social-work-receipt-normalize.mjs";
import {readSocialReceiptEvidence,summarizeSocialReceiptEvidence,socialProviderReadbackKey} from "../../social-receipt-reconciliation.mjs";

type WorkEnv=Env&{DB:D1Database;EWM_MEDIA?:R2Bucket};
type Receipt={batch_id:string;item_id:string;item_sha256:string;action_key:string;
 platform:string;provider?:string|null;provider_post_id?:string|null;provider_url?:string|null;
 outcome:string;scheduled_at?:string|null;scheduled_melbourne_date_time?:string|null;checked_at:string;reason?:string|null;source_asset_sha256?:string|null};
const HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:HEADERS});
const fail=(error:string,status:number)=>json({ok:false,error},status);
const ROOT="social/work-schedule-receipts/v1/";
const STORE=(key:string)=>ROOT+key+".json";
const HASH=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9-]{36}$/i;
const PLATFORMS=new Set(["facebook","instagram","tiktok","youtube","linkedin"]);
const PROVIDERS=new Set(["metricool","buffer","socialchamp","native"]);
const OUTCOMES=new Set(["scheduled","published","held","failed"]);
const DOMAINS:Record<string,string[]>={
 metricool:["metricool.com"],buffer:["buffer.com"],socialchamp:["socialchamp.io","socialchamp.com"],
 native:["facebook.com","instagram.com","youtube.com","youtu.be","tiktok.com","linkedin.com","threads.net","meta.com"]
};
const hasHost=(url:string,provider:string)=>{
 try{
  const parsed=new URL(url);
  if(parsed.protocol!=="https:"||parsed.username||parsed.password)return false;
  return (DOMAINS[provider]||[]).some(domain=>parsed.hostname===domain||parsed.hostname.endsWith("."+domain));
 }catch{return false;}
};
const validDate=(value:unknown)=>typeof value==="string"&&value.length<=48&&
 /^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value));
const safeStr=(x:unknown,max:number)=>typeof x==="string"&&x.length>0&&x.length<=max&&
 !/[\x00-\x08\x0b-\x1f\x7f]/.test(x);
const existingInfo=async(env:WorkEnv,key:string)=>{
 const object=await env.EWM_MEDIA?.get(STORE(key));
 if(!object)return null;
 try {const receipt=await object.json<any>();
  return {outcome:receipt.outcome||"recorded",provider:receipt.provider||"",
   provider_post_id:receipt.provider_post_id||null};
 }catch{return {outcome:"recorded",provider:"",provider_post_id:null};}
};
async function approvedItem(env:WorkEnv,batchId:string,itemId:string){
 const b=await env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256 FROM social_batches WHERE id=? LIMIT 1")
  .bind(batchId).first<any>();
 if(!b||!["approved_pending_handoff","handoff_pending","reported_unverified"].includes(String(b.status)))return null;
 if(await sha256(b.manifest_json)!==b.manifest_sha256)return null;
 let manifest;try{manifest=JSON.parse(b.manifest_json);}catch{return null;}
 if(manifest.schema!=="ewm-social-batch-v1"||manifest.batch_id!==batchId)return null;
 const item=manifest.items?.find((x:any)=>x.item_id===itemId);
 return item||null;
}
const sameItemReceipt=(receipt:any,batchId:string,item:any)=>receipt&&
 receipt.batch_id===batchId&&receipt.item_id===item.item_id&&
 receipt.action_key===item.action_key&&receipt.item_sha256===item.item_sha256&&
 receipt.platform===item.platform;
const authorised=async(request:Request,env:WorkEnv)=>
 isOwnerApplicationHost(new URL(request.url).hostname)&&!!(await requireOwner(request,env));
export const onRequestGet:PagesFunction<WorkEnv>=async({request,env})=>{
 if(!await authorised(request,env))return fail("Owner sign-in required.",401);
 if(!env.DB||!env.EWM_MEDIA)return fail("CRM receipt storage is unavailable.",503);
 const batchId=new URL(request.url).searchParams.get("batch_id")||"";
 if(batchId&&!UUID.test(batchId))return fail("The requested batch ID is invalid.",400);
 try{
  const rows=batchId?
   [await env.DB.prepare("SELECT id,manifest_json,manifest_sha256 FROM social_batches WHERE id=? LIMIT 1").bind(batchId).first<any>()].filter(Boolean):
   (await env.DB.prepare("SELECT id,manifest_json,manifest_sha256 FROM social_batches WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') ORDER BY approved_at DESC LIMIT 50").all<any>()).results||[];
  if(batchId&&!rows.length)return fail("The approved batch was not found.",404);
  const records=[],manualReports=[],providerRows=(await env.DB.prepare(
   "SELECT batch_id,item_id,provider,provider_post_id,reported_state,evidence_class,verified_at,reported_at FROM social_provider_receipts ORDER BY reported_at DESC LIMIT 500"
  ).all<any>()).results||[];
  const providerMap=new Map<string,any>();
  for(const providerRow of providerRows){
   if(providerRow.evidence_class!=="provider_readback_verified"||!providerRow.verified_at)continue;
   const key=String(providerRow.batch_id)+"|"+String(providerRow.item_id);if(!providerMap.has(key))providerMap.set(key,providerRow);
  }
  for(const row of rows){
   if(await sha256(row.manifest_json)!==row.manifest_sha256)continue;
   let manifest;try{manifest=JSON.parse(row.manifest_json);}catch{continue;}
   for(const item of (manifest.items||[]).slice(0,10)){
    if(!HASH.test(String(item.action_key||"")))continue;
    const ownerManual=await env.EWM_MEDIA.get("social/manual-owner-reports/v1/"+item.action_key+".json");
    if(ownerManual){
     try{
      const report=await ownerManual.json<any>();
      if(report.schema==="ewm-manual-owner-post-v1"&&report.batch_id===row.id&&
        report.item_id===item.item_id&&report.item_sha256===item.item_sha256)
       manualReports.push(report);
     }catch{/* Manual report remains held; no independent provider fact inferred. */}
    }
    const raw=await env.EWM_MEDIA.get(STORE(item.action_key));
    if(!raw)continue;
    try{
     const receipt=await raw.json<any>();
     if(receipt.batch_id===row.id&&receipt.item_id===item.item_id&&
      receipt.item_sha256===item.item_sha256){
      const evidence=await readSocialReceiptEvidence(env.EWM_MEDIA,String(row.id),item,
       providerMap.get(String(row.id)+"|"+String(item.item_id))||null);
      records.push({...receipt,title:String(item.title||item.concept||"Finished post").slice(0,180),
       approved_scheduled_at:item.publish_at,approved_text_sha256:item.text_sha256,
       provider_readback:evidence.provider_readback,
       ...evidence.status});
     }
    }catch{}
   }
  }
  records.sort((a:any,b:any)=>String(b.stored_at||"").localeCompare(String(a.stored_at||"")));
  const reconciliation=summarizeSocialReceiptEvidence(records);
  return json({ok:true,batch_id:batchId||null,receipts:records,
   saved_count:records.length,unique_scheduled_posts:reconciliation.unique_scheduled_posts,
   reconciliation,manual_reports:manualReports,manual_reported_count:manualReports.length,
   source:"private_production_receipt_store_plus_provider_readbacks",
   verification:"owner_receipt_and_provider_readback_kept_separate"});
 }catch{return fail("Could not read saved Work receipts. Please check your Production sign-in.",503);}
};
export const onRequestPost:PagesFunction<WorkEnv>=async({request,env})=>{
 const owner=await requireOwner(request,env);
 if(!owner||!isOwnerApplicationHost(new URL(request.url).hostname))return fail("Owner sign-in required.",401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return fail("Upload receipts from the signed-in CRM page.",403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return fail("Upload the original WORK_RECEIPTS.json file.",415);
 if(!env.DB||!env.EWM_MEDIA)return fail("CRM receipt storage is unavailable.",503);
 if(Number(request.headers.get("content-length")||0)>80000)return fail("Receipt file exceeds the 80 KB limit.",413);
 let body:any;
 try{
  const raw=await request.text();
  if(raw.length>80000)return fail("Receipt file exceeds the 80 KB limit.",413);
  body=JSON.parse(raw);
 }catch{return fail("The selected file is not valid JSON. The original WORK_RECEIPTS.json has not been changed.",400);}
 if(body?.schema==="ewm-social-provider-readback-v1"){
  const batchId=String(body.batch_id||""),itemId=String(body.item_id||""),actionKey=String(body.action_key||"");
  const label="Provider schedule check for item "+itemId.slice(0,12);
  if(!UUID.test(batchId)||!UUID.test(itemId)||!HASH.test(actionKey)||
     !HASH.test(String(body.item_sha256||""))||!PLATFORMS.has(String(body.platform||""))||
     !safeStr(body.provider,40)||!safeStr(body.provider_url,1500)||
     !validDate(body.scheduled_at)||!HASH.test(String(body.observed_text_sha256||""))||
     body.confirm_exact_match!==true)
   return fail(label+": confirm an exact platform, caption and schedule match. No receipt evidence was changed.",400);
  let item:any;
  try{item=await approvedItem(env,batchId,itemId);}
  catch{return fail(label+": the CRM could not read the approved work order.",503);}
  if(!item||item.action_key!==actionKey||item.item_sha256!==body.item_sha256||
     item.platform!==body.platform||item.publish_at!==body.scheduled_at||
     item.text_sha256!==body.observed_text_sha256)
   return fail(label+": the identity, approved caption or approved schedule does not match the immutable work order.",409);
  const receiptObject=await env.EWM_MEDIA.get(STORE(actionKey));
  const receipt=await receiptObject?.json<any>().catch(()=>null);
  if(!sameItemReceipt(receipt,batchId,item)||receipt.outcome!=="scheduled"||
     receipt.provider!==body.provider||receipt.provider_url!==body.provider_url||
     providerForUrl(body.provider_url)!==body.provider||receipt.scheduled_at!==item.publish_at)
   return fail(label+": no matching scheduled receipt is available to reconcile. No provider job was changed.",409);
  const key=socialProviderReadbackKey(batchId,itemId),priorObject=await env.EWM_MEDIA.get(key);
  let prior:any=null;
  if(priorObject){
   prior=await priorObject.json<any>().catch(()=>null);
   if(!prior||prior.schema!=="ewm-social-provider-readbacks-v1"||prior.batch_id!==batchId||
      prior.item_id!==itemId||prior.action_key!==actionKey||prior.item_sha256!==item.item_sha256||
      !Array.isArray(prior.observations))
    return fail(label+": the existing provider readback history is unreadable. It was left unchanged.",409);
  }
  const observationBase={schema:"ewm-social-provider-readback-v1",batch_id:batchId,item_id:itemId,
   action_key:actionKey,item_sha256:item.item_sha256,
   platform:item.platform,provider:body.provider,provider_url:body.provider_url,provider_state:"scheduled",
   scheduled_at:item.publish_at,observed_text_sha256:item.text_sha256,
   evidence_class:"owner_authenticated_provider_ui_readback",provider_id_visible:false,
   provider_id_verified:false,provider_post_id:null};
  const signature=await sha256(JSON.stringify(observationBase));
  if((prior?.observations||[]).some((x:any)=>x?.signature===signature))
   return json({ok:true,status:"already_recorded",batch_id:batchId,item_id:itemId,
    schedule_status:"provider_confirmed",identifier_status:receipt.provider_post_id?"owner_reported_id_unverified":"not_supplied",
    publication_confirmed:false,customer_or_provider_action_performed:false});
  if((prior?.observations||[]).length>=100)
   return fail(label+": the evidence history reached its safe limit. Existing history was preserved.",409);
  const checkedAt=new Date().toISOString();
  const observation={...observationBase,signature,checked_at:checkedAt,
   checked_by:String((owner as any)?.email||"owner").slice(0,254)};
  const envelope={schema:"ewm-social-provider-readbacks-v1",batch_id:batchId,item_id:itemId,
   action_key:actionKey,item_sha256:item.item_sha256,observations:[...(prior?.observations||[]),observation]};
  try{await env.EWM_MEDIA.put(key,JSON.stringify(envelope),{
   httpMetadata:{contentType:"application/json"},
   customMetadata:{batch_id:batchId,item_id:itemId,provider:String(body.provider),state:"scheduled",identifier_verified:"false"}
  });}catch{return fail(label+": the private readback could not be saved. Existing schedules and receipts are unchanged.",503);}
  return json({ok:true,status:"saved",batch_id:batchId,item_id:itemId,checked_at:checkedAt,
   schedule_status:"provider_confirmed",identifier_status:receipt.provider_post_id?"owner_reported_id_unverified":"not_supplied",
   publication_confirmed:false,customer_or_provider_action_performed:false});
 }
 const normalized=normalizeWorkReceiptFile(body);
 if(!normalized.ok)return fail(String(normalized.error),400);
 const receipts=normalized.receipts as Receipt[];
 // Validate every item against the immutable approved manifest before writing.
 const prepared:{record:Receipt;key:string;prior:any;approved_at:string|null}[]=[];
 const seen=new Set<string>();
 for(const v of receipts){
  const label=String(v.platform||"unknown")+" post "+String(v.item_id||"").slice(0,12);
  const batchId=String(v.batch_id||""),itemId=String(v.item_id||"");
  if(!UUID.test(batchId)||!UUID.test(itemId)||!HASH.test(String(v.action_key||""))||
   !HASH.test(String(v.item_sha256||""))||seen.has(String(v.action_key))||
   !PLATFORMS.has(v.platform)||!OUTCOMES.has(v.outcome)||!validDate(v.checked_at))
   return fail(label+": the approved item identity or time is invalid. Nothing was saved.",400);
  seen.add(String(v.action_key));
  let item:any;
  try{item=await approvedItem(env,batchId,itemId);}
  catch{return fail(label+": the CRM could not read the approved work order.",503);}
  if(!item)return fail(label+": this item is not in an approved live CRM batch. Verify the ZIP was generated from the current live CRM.",409);
  if(item.item_sha256!==v.item_sha256||item.action_key!==v.action_key||item.platform!==v.platform)
   return fail(label+": the item hash, action key or platform does not match the original approved post.",409);
  if(v.source_asset_sha256&&v.source_asset_sha256!==item.asset_sha256)
   return fail(label+": the recorded original media hash does not match the approved file.",409);
  let approvedAt:string|null=null;
  if(v.outcome==="scheduled"||v.outcome==="published"){
   if(!PROVIDERS.has(String(v.provider||""))||
    !safeStr(v.provider_url,1500)||providerForUrl(v.provider_url)!==v.provider)
    return fail(label+": provide a genuine Metricool, Buffer, Social Champ or native scheduler URL, not an unrelated link.",400);
   if(v.provider_post_id!==null&&v.provider_post_id!==undefined&&!safeStr(v.provider_post_id,250))
    return fail(label+": the provider ID has invalid characters. Leave it blank if Social Champ did not show one.",400);
   if(v.outcome==="published"&&!v.provider_post_id)
    return fail(label+": publication needs the actual public post ID. A schedule-only queue can be saved as scheduled, awaiting verification.",400);
   const check=validateReceiptSchedule(v,item);
   if(!check.ok)return fail(label+": "+check.error,409);
   approvedAt=check.approved_at||null;
  }else if(!safeStr(v.reason,800)){
   return fail(label+": a held or failed job requires an explanation.",400);
  }
  let prior:any;
  try{prior=await existingInfo(env,String(v.action_key));}
  catch{return fail(label+": the existing receipt could not be checked.",503);}
  if(prior){
   if(prior.outcome==="recorded")return fail(label+": an older receipt is unreadable. Resolve this before changing its status.",409);
   if(["scheduled","published"].includes(prior.outcome)){
    if(prior.provider!==v.provider)return fail(label+": a different provider is already recorded. Reconcile before attempting this job again.",409);
    if(!["scheduled","published"].includes(v.outcome))
     return fail(label+": a recorded schedule cannot be replaced with a held status.",409);
   }
  }
  prepared.push({record:v,key:STORE(String(v.action_key)),prior,approved_at:approvedAt});
 }
 const results:any[]=[];
 try{
  for(const entry of prepared){
   const v=entry.record;
   const prior=entry.prior;
   // Re-uploads are safe. Upgrade a provisional schedule only when an actual
   // individual provider ID becomes available; never replace a verified ID.
   const upgrade=prior&&prior.outcome==="scheduled"&&
    !prior.provider_post_id&&Boolean(v.provider_post_id)&&
    prior.provider===v.provider;
   if(prior&&["scheduled","published"].includes(prior.outcome)&&!upgrade){
    results.push({item_id:v.item_id,status:"already_recorded",provider:prior.provider,
     outcome:prior.outcome,awaiting_provider_id:!prior.provider_post_id});
    continue;
   }
   const waitingForId=v.outcome==="scheduled"&&!v.provider_post_id;
   const saved={
    schema:"ewm-social-work-receipt-v1",source_schema:normalized.source_schema,
    batch_id:v.batch_id,item_id:v.item_id,item_sha256:v.item_sha256,
    action_key:v.action_key,platform:v.platform,provider:v.provider||null,
    provider_post_id:v.provider_post_id||null,provider_url:v.provider_url||null,
    outcome:v.outcome,scheduled_at:entry.approved_at||v.scheduled_at||null,
    reported_melbourne_time:v.scheduled_melbourne_date_time||null,
    checked_at:v.checked_at,reason:v.reason||null,stored_at:new Date().toISOString(),
    stored_by:owner.email,evidence_class:"work_reported_unverified",
    provider_verified:false,awaiting_provider_id:waitingForId,
    next_action:waitingForId?"Confirm the scheduled item in Social Champ when its individual post ID becomes visible. Do not schedule a duplicate.":"Check provider readback when available."
   };
   await env.EWM_MEDIA.put(entry.key,JSON.stringify(saved),{
    httpMetadata:{contentType:"application/json"},
    customMetadata:{outcome:v.outcome,provider:String(v.provider||""),
     batch_id:v.batch_id,item_id:v.item_id,awaiting_provider_id:String(waitingForId)}
   });
   results.push({item_id:v.item_id,status:upgrade?"updated":"saved",
    outcome:v.outcome,provider:v.provider||null,awaiting_provider_id:waitingForId});
  }
 }catch{
  return json({ok:false,error:"Receipt storage failed for part of this file. Saved item IDs are listed so Work will not schedule any post twice.",
    accepted:results.filter(x=>x.status==="saved"||x.status==="updated").length,results},503);
 }
 const accepted=results.filter(x=>x.status==="saved"||x.status==="updated").length;
 return json({ok:true,accepted,already_recorded:results.filter(x=>x.status==="already_recorded").length,
  scheduled_or_published:results.filter(x=>["scheduled","published"].includes(x.outcome)).length,
  awaiting_provider_confirmation:results.filter(x=>x.awaiting_provider_id).length,
  results,storage:"private CRM R2",verification:"work_reported_unverified",
  message:"Work receipts stored. Any Social Champ schedule without an individual post ID is provisional, preserved and excluded from repeat scheduling."});
};

