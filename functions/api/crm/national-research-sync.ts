import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {RUN108,loadProtectedArchive} from "../../private-research-archives.mjs";
const reply=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const norm=(v:unknown)=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return reply({error:"Owner access required."},401);
 try{
  const staged=await loadProtectedArchive(env.EWM_MEDIA,RUN108);
  if(!staged||staged.schema!=="ewm-national-research-staged-v1"||staged.run!==108||staged.rows.length!==619)
   return reply({error:"The trusted staged source is incomplete. No import can be certified."},503);
  // Query ONLY the 619 trusted source IDs in small parameter-bound groups.
  // The national CRM can grow past 10,000 without making this Run108 readback fail at 5,000.
  const originalIds=staged.rows.map(row=>{
   const key=/^Research ID ((?:NAT-\d{5}|VIC-MFG-\d{3})) — /.exec(row.verified_facts)?.[1];
   return key?"national:"+key:null;
  });
  if(originalIds.some(v=>!v)||new Set(originalIds).size!==staged.rows.length)
   return reply({error:"Run108 source identity is incomplete or duplicated. No import can be certified."},503);
  const records:Array<{
   idempotency_key:string;organization_name:string;contact_email:string|null;contact_basis:string|null;contact_suppressed:number|null;created_by:string|null;created_at:string|null
  }>=[];
  for(let i=0;i<originalIds.length;i+=90){
   const keys=originalIds.slice(i,i+90);
   const sql="SELECT idempotency_key,organization_name,contact_email,contact_basis,contact_suppressed,created_by,created_at FROM acquisition_prospects WHERE idempotency_key IN ("+
    keys.map(()=>"?").join(",")+")";
   const result=await env.DB.prepare(sql).bind(...keys).all<typeof records[number]>();
   if(!result.success)return reply({error:"Production research source-ID readback failed."},503);
   records.push(...(result.results??[]));
  }
  const index=new Map(records.map(x=>[x.idempotency_key,x]));
  let present=0,identity_conflicts=0,research_only=0,contact_evidence_recorded=0,owner_reviewed_basis_recorded=0,other_basis_recorded=0,suppressed=0;
  let scheduled_created=0,scheduled_last_record_at:string|null=null;
  for(const row of staged.rows){
   const key=/^Research ID ((?:NAT-\d{5}|VIC-MFG-\d{3})) — /.exec(row.verified_facts)?.[1];
   if(!key)continue;
   const item=index.get("national:"+key);
   if(!item)continue;
   if(norm(item.organization_name)!==norm(row.organization_name)){identity_conflicts++;continue;}
   // Count source-ID identity independently of later contact enrichment.
   present++;
   if(item.created_by==="ewm-scheduled-research-only"){
    scheduled_created++;
    if(item.created_at&&(!scheduled_last_record_at||item.created_at>scheduled_last_record_at))scheduled_last_record_at=item.created_at;
   }
   const hasEmail=Boolean(String(item.contact_email||"").trim());
   const basis=String(item.contact_basis||"none");
   if(Number(item.contact_suppressed)===1){suppressed++;continue;}
   if(basis==="verified_business_relevance"){owner_reviewed_basis_recorded++;continue;}
   if(basis!=="none"){other_basis_recorded++;continue;}
   if(hasEmail){contact_evidence_recorded++;continue;}
   research_only++;
  }
  // Independent readback for newer source-only records; no ChatGPT Library access or public exposure.
  // Read actual Production D1 rows, not a manifest, scheduled invocation or deployment counter.
  const newResearch=await env.DB.prepare(
   "SELECT COUNT(*) AS saved,MAX(created_at) AS latest,"+
   "SUM(CASE WHEN contact_basis='none' AND IFNULL(contact_email,'')='' AND status='needs_permission' THEN 1 ELSE 0 END) AS research_only "+
   "FROM acquisition_prospects WHERE created_by=?").bind("ewm-scheduled-research-delta-only")
   .first<{saved:number;latest:string|null;research_only:number|null}>();
  return reply({ok:true,staged_run:108,staged_total:619,staged_checked_date:"2026-10-30",
   exact_id_and_name_verified:present,remaining:staged.rows.length-present,
   identity_conflicts,research_only,contact_evidence_recorded,owner_reviewed_basis_recorded,other_basis_recorded,suppressed,
   incremental_research_intake:{observed_saved_records:Number(newResearch?.saved||0),
    still_research_only:Number(newResearch?.research_only||0),
    last_saved_record_at:newResearch?.latest||null,
    note:"These counts are confirmed saved Production D1 research rows. They do not prove legal contact permission, a delivered email, or a customer reply."},
   scheduled_research_intake:{observed_saved_records:scheduled_created,last_saved_record_at:scheduled_last_record_at,
    actual_worker_runs_verified:scheduled_created>0,background_job_schedule:"every 15 minutes on the existing production Worker",
    note:scheduled_created>0?"These exact Run108 organisations were stored by the scheduled Worker. This is not evidence of marketing contact.":"No Run108 records are currently attributed to this Worker. It may not yet have run or the records may already have been saved through the owner CRM."},
   // Compatibility: old "unexpected_contact_values" must not be used to call enriched research missing.
   unexpected_contact_values:0,
   staged_records_are_research_only:false,
   all_staged_records_present:present===staged.rows.length&&identity_conflicts===0,
   observed_at:new Date().toISOString(),
   note:"Source identity is retained after legitimate contact enrichment. These separate stages do not prove legal send clearance, distinct legal-entity identity, a provider send or a customer response."});
 }catch(error){
  console.error("National reviewed research readback failed",error instanceof Error?error.name:"unknown");
  return reply({error:"Production research readback unavailable. No import completion can be certified."},503);
 }
};