import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {RESEARCH_SNAPSHOT,V5_ARCHIVE,loadProtectedArchive} from "../../private-research-archives.mjs";
import {loadPrivateStudioCatalogues} from "../../private-studio-catalogues.mjs";
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner access required."},401);
 const [snapshot,archive,catalogues]=await Promise.all([loadProtectedArchive(env.EWM_MEDIA,RESEARCH_SNAPSHOT),loadProtectedArchive(env.EWM_MEDIA,V5_ARCHIVE),loadPrivateStudioCatalogues(env.EWM_MEDIA)]);
 if(!snapshot||!archive||!catalogues)return json({error:"Private research sources unavailable. No import or approval is certified."},503);
 const {STUDIO_REFERENCE_PACKS}=catalogues["studio-knowledge-catalog"].values;
 let crm_research_sync:{verified:boolean;research_rows:number|null;distinct_national_source_ids:number|null;unexpected_email_rows:number|null;warning:string}={
  verified:false,research_rows:null,distinct_national_source_ids:null,unexpected_email_rows:null,
  warning:"Production CRM source status could not be checked. No import count is inferred."
 };
 try{
  const x=await env.DB.prepare("SELECT COUNT(*) AS research_rows,COUNT(DISTINCT substr(verified_facts,13,instr(substr(verified_facts,13),' ')-1)) AS source_ids,SUM(CASE WHEN contact_email IS NOT NULL AND trim(contact_email)<>'' THEN 1 ELSE 0 END) AS with_email FROM acquisition_prospects WHERE verified_facts LIKE 'Research ID NAT-%' OR verified_facts LIKE 'Research ID VIC-MFG-%'").first<{research_rows:number;source_ids:number;with_email:number|null}>();
  if(x)crm_research_sync={verified:true,research_rows:Number(x.research_rows),distinct_national_source_ids:Number(x.source_ids),unexpected_email_rows:Number(x.with_email??0),
   warning:"Live CRM source-tagged records may come from earlier research runs; this is not proof all Run108 candidates were imported."};
 }catch(error){console.error("CRM research readback unavailable",error instanceof Error?error.name:"unknown");}
 return json({
  observed_at:new Date().toISOString(),
  snapshot_date:snapshot.date,
  run:snapshot.run,
  source:"dated_ChatGPT_Library_metadata_snapshot_not_live_sync",
  crm_research_sync,
  library_folder:snapshot.library_folder,
  source_files:snapshot.source_files,
  counts:snapshot.counts,
  business_use_cases:snapshot.business_use_cases,
  knowledge:{
   historical_items:archive.counts.research_items,
   historical_categories:archive.counts.category_counts,
   current_verified_items:null,
   current_approval_count:0,
   status:"historical_questions_require_current_fact_check"
  },
  studio:{
   referenced_source_packs:STUDIO_REFERENCE_PACKS.length,
   production_import_verified:false,
   live_media_files_verified:false,
   publishing_verified:false
  },
  contact_ready_verified:false,
  worker_research_sync_verified:false,
  warning:"This dated snapshot does not connect ChatGPT Library files directly to the live CRM. Contact lists remain on hold; no email, consent, outreach or publishing authority transfers."
 });
};
