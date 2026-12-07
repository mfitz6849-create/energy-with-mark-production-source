import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {WHY_PROPOSALS,RUN108,loadProtectedArchive} from "../../private-research-archives.mjs";
import {validateRecipientWhyFact,melbourneSourceDay} from "../../acquisition-why-policy.mjs";
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const normalized=(v:unknown)=>String(v||"").toLowerCase().trim().replace(/\s+/g," ");
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return json({error:"Owner sign-in required."},401);
 try{
  const [proposals,run108]=await Promise.all([loadProtectedArchive(env.EWM_MEDIA,WHY_PROPOSALS),loadProtectedArchive(env.EWM_MEDIA,RUN108)]);
  if(!proposals||!run108||proposals.schema!=="ewm-acquisition-why-proposals-v1"||proposals.run!==108||
     proposals.rows.length>100||run108.rows.length!==619)
   return json({error:"The internal research suggestions could not be checked."},503);
  const originals=new Map<string,{organization_name:string;source_url:string;source_checked_at:string}>();
  for(const item of run108.rows){
   const id=/^Research ID ((?:NAT-\d{5}|VIC-MFG-\d{3})) — /.exec(item.verified_facts)?.[1];
   if(id)originals.set(id,item);
  }
  const now=melbourneSourceDay(),seen=new Set<string>();
  const checked=[];
  for(const row of proposals.rows){
   const original=originals.get(row.research_id);
   const date=/^\d{4}-\d{2}-\d{2}$/.test(row.source_checked_on)?
    Date.parse(row.source_checked_on+"T00:00:00Z"):NaN;
   if(!original||seen.has(row.research_id)||!validateRecipientWhyFact(row.fact).ok||
      normalized(row.organization_name)!==normalized(original.organization_name)||
      row.source_url!==original.source_url||row.source_checked_on!==original.source_checked_at||
      !Number.isFinite(date)||date>now||now-date>90*86400000||
      row.owner_checked!==false||row.permission_recorded!==false||
      row.independent_web_check!==false)return json({error:"A research suggestion failed source or safety checks. Nothing was approved."},503);
   seen.add(row.research_id);checked.push(row);
  }
  // Same D1 used by Find More Customers; never infer an imported record from a static research file.
  const keys=checked.map(r=>"national:"+r.research_id);
  const markers=keys.map(()=>"?").join(",");
  const query="SELECT id,organization_name,idempotency_key,source_url,contact_suppressed,status,source_type FROM acquisition_prospects WHERE idempotency_key IN ("+markers+")";
  const result=await env.DB.prepare(query).bind(...keys).all<{
   id:string;organization_name:string;idempotency_key:string;source_url:string;contact_suppressed:number;status:string;source_type:string
  }>();
  if(!result.success)return json({error:"Live CRM research suggestions could not be checked."},503);
  const found=new Map((result.results||[]).map(x=>[x.idempotency_key,x]));
  const savedIds=(result.results||[]).map(x=>x.id);
  const recorded=new Set<string>();
  if(savedIds.length){
   const events=await env.DB.prepare(
    "SELECT prospect_id,details_json FROM acquisition_events WHERE prospect_id IN ("+
    savedIds.map(()=>"?").join(",")+
    ") AND event_type='research_logged' AND json_valid(details_json)=1 AND json_extract(details_json,'$.kind')='checked_outreach_reason_v1'"
   ).bind(...savedIds).all<{prospect_id:string;details_json:string}>();
   if(!events.success)return json({error:"The personal research history could not be checked."},503);
   const reverse=new Map((result.results||[]).map(x=>[x.id,x.idempotency_key]));
   for(const event of events.results||[]){
    try{
     const detail=JSON.parse(event.details_json);
     const id=reverse.get(event.prospect_id)?.replace(/^national:/,"");
     const proposal=checked.find(p=>p.research_id===id);
     if(proposal&&detail.owner_checked===true&&detail.marketing_permission_granted===false&&
        detail.fact===proposal.fact&&detail.source_url===proposal.source_url)
      recorded.add(id!);
    }catch{}
   }
  }
  let in_crm=0,needs_import=0,blocked=0,ready_for_source_check=0,already_reviewed=0;
  const items=checked.map(p=>{
   const item=found.get("national:"+p.research_id);
   const identity_ok=!!item&&normalized(item.organization_name)===normalized(p.organization_name)&&item.source_url===p.source_url;
   const held=!!item&&(Number(item.contact_suppressed)===1||item.status==="disqualified");
   const state=!item?"not_imported":!identity_ok?"identity_conflict":held?"held":recorded.has(p.research_id)?"already_recorded":"ready_for_source_review";
   if(state==="not_imported")needs_import++;
   if(state==="identity_conflict"||state==="held")blocked++;
   if(identity_ok)in_crm++;
   if(state==="ready_for_source_review")ready_for_source_check++;
   if(state==="already_recorded")already_reviewed++;
   return {
    research_id:p.research_id,organization_name:p.organization_name,source_url:p.source_url,
    source_checked_on:p.source_checked_on,suggested_fact:p.fact,
    state,prospect_id:state==="ready_for_source_review"?item?.id:null,
    source_type:state==="ready_for_source_review"?item?.source_type:null,
    owner_checked:state==="already_recorded",independent_live_web_verification:false,marketing_permission_granted:false,
    email_or_campaign_created:false
   };
  });
  return json({ok:true,source:"run108_research_candidate_manifest",observed_at:new Date().toISOString(),
   proposal_count:items.length,crm_matched_identity_count:in_crm,
   available_to_review:ready_for_source_check,already_reviewed,needs_import,held_or_conflicting:blocked,
   items,automatic_research_model_active:false,automatic_transfer_from_chatgpt_library:false,
   note:"Suggestions are derived from earlier research, not newly web-verified. Review the original source before recording any fact. No contact permission, email address, draft or customer message is supplied."});
 }catch(error){
  console.error("Acquisition why candidate inbox failed",error instanceof Error?error.name:"unknown");
  return json({error:"Could not verify research suggestions against the live CRM."},503);
 }
};