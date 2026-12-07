// Owner-only bridge from the existing private research Library inventory to
// the ONE CRM Knowledge Hub. Listing a source is not importing or validating it.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {V5_ARCHIVE,loadProtectedArchive} from "../../private-research-archives.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket,DB?:D1Database};
const INVENTORY="owner/knowledge-hub/archive/research-source-inventory-2026-11-13.json";
const RECOVERY="owner/business-manager/research-archive/v5-v7-original-recovery-2026-10-20.zip";
const reply=(v:unknown,status=200)=>Response.json(v,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff",
 "referrer-policy":"no-referrer"
}});
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||!(await requireOwner(request,env)))
  return reply({error:"Owner access required"},401);
 if(!env.EWM_MEDIA)return reply({error:"Existing private research archive storage is unavailable"},503);
 const download=url.searchParams.get("download");
 if(download){
  if(download==="source"){
   const sourceId=String(url.searchParams.get("source_id")||"");
   if(!/^file_[0-9a-f]{32}$/.test(sourceId)||!env.DB)return reply({error:"Original source unavailable"},404);
   const job=await env.DB.prepare("SELECT evidence_json FROM ewm_native_agent_jobs WHERE kind='historical_research_review' AND idempotency_key=? LIMIT 1").bind("historical-review:"+sourceId).first();
   let evidence:any;try{evidence=JSON.parse(String(job?.evidence_json||""))}catch{return reply({error:"Original source not yet staged"},404)}
   const key=String(evidence.snapshot_key||""),hash=String(evidence.content_sha256||"");
   if(evidence.file_id!==sourceId||!key.startsWith("owner/knowledge-hub/recovered-sources/"+sourceId+"/"+hash+".")||!/\\.(md|txt|csv|json|jsonl)$/.test(key)||
    !/^[0-9a-f]{64}$/.test(hash)||!key.includes("/"+hash+"."))
    return reply({error:"Original source snapshot identity mismatch"},503);
   const object=await env.EWM_MEDIA.get(key);
   if(!object||object.customMetadata?.content_sha256!==hash||
    object.size!==Number(evidence.bytes))return reply({error:"Private source snapshot not verified"},503);
   const fileName=String(evidence.file_name||"historic-research.txt").replace(/[^a-zA-Z0-9_.-]/g,"_").slice(0,120);
   return new Response(object.body,{headers:{
    "content-type":"text/plain; charset=utf-8",
    "content-disposition":'attachment; filename="'+fileName+'"',
    "cache-control":"private, no-store","x-content-type-options":"nosniff",
    "referrer-policy":"no-referrer"}});
  }
  if(download!=="recovery")return reply({error:"Unsupported archive"},400);
  const object=await env.EWM_MEDIA.get(RECOVERY);
  if(!object)return reply({error:"Original recovery archive not verified in private storage"},503);
  return new Response(object.body,{headers:{
   "content-type":"application/zip","content-disposition":
    'attachment; filename="Energy_With_Mark_V5_V7_Research_Recovery_2026-10-20.zip"',
   "cache-control":"private, no-store","x-content-type-options":"nosniff",
   "referrer-policy":"no-referrer"
  }});
 }
 try{
  const object=await env.EWM_MEDIA.get(INVENTORY);
  if(!object)return reply({error:"Original research inventory not yet registered"},503);
  const manifest=JSON.parse(await object.text());
  if(manifest.schema!=="ewm-knowledge-hub-source-inventory-v1"||
    manifest.complete!==true||!Array.isArray(manifest.sources)||
    manifest.source_count!==manifest.sources.length)
   return reply({error:"Research inventory failed completeness check"},503);
  const q=String(url.searchParams.get("q")||"").trim().toLowerCase().slice(0,100);
  const category=String(url.searchParams.get("category")||"").trim().slice(0,70);
  const offsetRaw=Number(url.searchParams.get("offset")||0);
  const offset=Number.isSafeInteger(offsetRaw)&&offsetRaw>=0&&offsetRaw<=manifest.sources.length?offsetRaw:0;
  const categories=manifest.category_counts||{};
  if(category&&!Object.prototype.hasOwnProperty.call(categories,category))
   return reply({error:"Unsupported source category"},400);
  const filtered=manifest.sources.filter((x:any)=>(!category||x.category===category)&&
    (!q||String(x.file_name||"").toLowerCase().includes(q)));
  const visible=filtered.slice(offset,offset+25);
  let recovery:{snapshotted_original_files:number,pending_specialist_review:number,completed_review_jobs:number}|null=null;
  const statusById=new Map<string,string>();
  if(env.DB){
   try{
    const counts=await env.DB.prepare("SELECT status,COUNT(*) AS n FROM ewm_native_agent_jobs WHERE kind='historical_research_review' GROUP BY status").all();
    const groups=counts.results||[];
    recovery={snapshotted_original_files:groups.reduce((s:any,x:any)=>s+Number(x.n||0),0),
     pending_specialist_review:groups.filter((x:any)=>x.status==='delegated').reduce((s:any,x:any)=>s+Number(x.n||0),0),
     completed_review_jobs:groups.filter((x:any)=>x.status==='completed').reduce((s:any,x:any)=>s+Number(x.n||0),0)};
    if(visible.length){
     const keys=visible.map((x:any)=>"historical-review:"+String(x.source_id));
     const marks=keys.map(()=>"?").join(",");
     const rows=await env.DB.prepare("SELECT idempotency_key,status FROM ewm_native_agent_jobs WHERE kind='historical_research_review' AND idempotency_key IN ("+marks+")").bind(...keys).all();
     for(const x of rows.results||[])statusById.set(String(x.idempotency_key).slice("historical-review:".length),String(x.status));
    }
   }catch{recovery=null}
  }
  const legacy=await loadProtectedArchive(env.EWM_MEDIA,V5_ARCHIVE);
  if(!legacy)return reply({error:"Private historical knowledge archive unavailable"},503);
  return reply({ok:true,source:"private_ChatGPT_Library_source_inventory_in_Cloudflare_R2",
   inventory_complete:true,catalogued_source_files:manifest.source_count,
   category_counts:categories,matched:filtered.length,offset,limit:25,recovery,
   sources:visible.map((x:any)=>({
    source_id:String(x.source_id||""),file_name:String(x.file_name||""),category:String(x.category||""),
    library_path:String(x.library_path||""),
    recovery_status:statusById.get(String(x.source_id||""))||"catalogued_only",
    status:statusById.has(String(x.source_id||""))?"Original content privately staged for specialist review; current facts and outreach not verified":"Library original registered; individual file contents and fresh facts not independently imported"
   })),
   historical_knowledge:{
    v5_items:legacy.counts.research_items,source_register:legacy.counts.source_register,
    future_evidence_topics:legacy.counts.second_stage_evidence_plan,
    searchable_in_existing_crm:true,original_recovery_archive_privately_stored:true,
    source_status:"historical_reference_requires_fresh_source_verification"
   },
   distinction:"Archive references are NOT verified current Knowledge Hub findings, CRM contacts, customer consent, grant eligibility or public content approval.",
   next_action:"Open a historical research record, verify current official sources and promote only through the existing guarded Knowledge Hub intake."});
 }catch{return reply({error:"Private research source inventory cannot be read or verified"},503)}
};
