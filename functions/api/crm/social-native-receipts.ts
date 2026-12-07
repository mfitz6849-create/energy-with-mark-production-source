// AFTER-THE-FACT native posting records, independent of CRM batch approval.
// This endpoint NEVER contacts a social provider or changes a publishing queue.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {normalizeNativeReceiptFile,captionFingerprint} from "../../social-native-receipt-policy.mjs";
type E=Env&{DB:D1Database};
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"};
const json=(v:unknown,status=200)=>Response.json(v,{status,headers});
const safe=(request:Request)=>isOwnerApplicationHost(new URL(request.url).hostname);
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!safe(request)||!(await requireOwner(request,env)))return json({ok:false,error:"Owner sign-in required."},401);
 if(!env.DB)return json({ok:false,error:"Reporting database unavailable."},503);
 try{
  const rows=await env.DB.prepare("SELECT id,provider,platform,account_id,provider_post_id,source_id,source_sha256,scheduled_at,reported_state,evidence_class,provider_url,checked_at,recorded_at FROM social_native_schedule_receipts ORDER BY recorded_at DESC,scheduled_at DESC LIMIT 100").all<any>();
  if(rows.success===false)throw Error("read unavailable");
  const receipts=(rows.results||[]).map((r:any)=>({...r,
   publication_confirmed:false,
   scheduling_reported:true,
   status_explanation:"Native platform schedule reported by authenticated Work; publication not independently verified."}));
  return json({ok:true,receipts,count:receipts.length,
   scheduled_reports:receipts.filter((r:any)=>r.reported_state==="scheduled").length,
   published_reports_unverified:receipts.filter((r:any)=>r.reported_state==="published").length,
   evidence_class:"work_reported_native_ui_unverified",
   note:"CRM reports the external booking; it does not approve, schedule, publish or verify a platform event."});
 }catch{return json({ok:false,error:"Could not read native provider reports. This does not affect any platform schedule."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const owner=await requireOwner(request,env);
 if(!safe(request)||!owner)return json({ok:false,error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)
  return json({ok:false,error:"Upload from the signed-in CRM page."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({ok:false,error:"Choose a native provider receipt JSON file."},415);
 if(!env.DB)return json({ok:false,error:"Reporting database unavailable. Your provider schedules remain unchanged."},503);
 if(Number(request.headers.get("content-length")||0)>80000)
  return json({ok:false,error:"Receipt file is larger than 80 KB."},413);
 let body:any;
 try{
  const raw=await request.text();
  if(raw.length>80000)throw Error("too large");
  body=JSON.parse(raw);
 }catch{return json({ok:false,error:"The file must be valid JSON under 80 KB."},400);}
 const parsed=normalizeNativeReceiptFile(body);
 if(!parsed.ok)return json({ok:false,error:parsed.error},400);
 const records=parsed.records as any[];
 const prepared:any[]=[];
 try{
  // Preflight every requested record BEFORE any inserts. Existing confirmed
  // provider IDs are never overwritten with a conflicting report.
  for(const receipt of records){
   const fingerprint=await captionFingerprint(receipt.caption);
   const existing=await env.DB.prepare(
    "SELECT id,provider,platform,account_id,provider_post_id,source_id,source_sha256,caption_sha256,scheduled_at,reported_state FROM social_native_schedule_receipts WHERE id=? LIMIT 1"
   ).bind(receipt.id).first<any>();
   if(existing&&[
    ["provider",receipt.provider],["platform",receipt.platform],
    ["account_id",receipt.account_id],["provider_post_id",receipt.provider_post_id],
    ["source_id",receipt.source_id],["source_sha256",receipt.source_sha256],
    ["caption_sha256",fingerprint],["scheduled_at",receipt.scheduled_at]
   ].some(([key,value])=>String(existing[key]||"")!==String(value||"")))
    return json({ok:false,error:"Conflicting receipt already exists for "+receipt.platform+" provider ID. No reporting records changed."},409);
   if(existing&&existing.reported_state==="published"&&receipt.reported_state!=="published")
    return json({ok:false,error:"A later report cannot downgrade a published report. No records changed."},409);
   if(existing&&receipt.reported_state==="failed")
    return json({ok:false,error:"A confirmed schedule cannot be replaced with failed in this importer."},409);
   prepared.push({...receipt,caption_sha256:fingerprint,existing:existing||null});
  }
  const writes=prepared.filter(x=>!x.existing);
  if(writes.length){
   const queries=writes.map(x=>env.DB.prepare(
    "INSERT OR IGNORE INTO social_native_schedule_receipts (id,provider,platform,account_id,provider_post_id,source_id,source_sha256,caption_sha256,scheduled_at,reported_state,evidence_class,provider_url,checked_at,evidence_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
   ).bind(x.id,x.provider,x.platform,x.account_id,x.provider_post_id,x.source_id,x.source_sha256,
    x.caption_sha256,x.scheduled_at,x.reported_state,x.evidence_class,x.provider_url,
    x.checked_at,JSON.stringify({source_media:body.source_media||null,
     provider_report:{platform:x.platform,account_id:x.account_id,provider_post_id:x.provider_post_id,
      caption:x.caption,provider_confirmation_text:x.confirmation,scheduled_at:x.scheduled_at,
      checked_at:x.checked_at,reported_state:x.reported_state}})));
   await env.DB.batch(queries);
  }
  const upgraded=[];
  // Updating a reported outcome is only allowed when Work supplies a public
  // platform URL. It never becomes independently provider-verified.
  for(const x of prepared.filter(x=>x.existing?.reported_state==="scheduled"&&x.reported_state==="published"&&x.provider_url)){
   await env.DB.prepare("UPDATE social_native_schedule_receipts SET reported_state='published',provider_url=?,checked_at=? WHERE id=? AND reported_state='scheduled'")
    .bind(x.provider_url,x.checked_at,x.id).run();
   upgraded.push(x.id);
  }
  const result=[];
  for(const x of prepared){
   const saved=await env.DB.prepare("SELECT id,reported_state FROM social_native_schedule_receipts WHERE id=? LIMIT 1").bind(x.id).first<any>();
   if(!saved)return json({ok:false,error:"At least one provider report could not be read back. Existing platform posts are unaffected.",results:result},503);
   result.push({platform:x.platform,account_id:x.account_id,provider_post_id:x.provider_post_id,
    status:upgraded.includes(x.id)?"updated":x.existing?"already_recorded":"saved",reported_state:saved.reported_state});
  }
  return json({ok:true,accepted:result.filter(x=>x.status==="saved"||x.status==="updated").length,
   already_recorded:result.filter(x=>x.status==="already_recorded").length,
   results:result,verification:"work_reported_native_ui_unverified",
   message:"Native booking reports saved. CRM did not approve or perform any publishing action."});
 }catch{return json({ok:false,error:"Saving native reports failed. No social-platform scheduling was changed."},503);}
};
