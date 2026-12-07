import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
// Owner-only, read-only prospecting screen. No CRM qualification updates and
// absolutely no inference that a contact is legally send-cleared.
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
type Counts={total:number;held:number;with_email:number;basis_recorded:number;research_only:number;needs_source_refresh:number};
type Candidate={id:string;organization_name:string;sector:string;state:string|null;source_url:string;source_checked_at:string;contact_email:string|null;contact_role:string|null;contact_basis:string;contact_address_source_url:string|null;contact_suppressed:number;status:string;verified_facts:string;has_opt_out:number;person_blocked:number};
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return respond({error:"Owner access required."},401);
 try{
  const counts=await env.DB.prepare(`SELECT
   COUNT(*) AS total,
   SUM(CASE WHEN contact_suppressed=1 OR status='disqualified' THEN 1 ELSE 0 END) AS held,
   SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND contact_email IS NOT NULL AND trim(contact_email)<>'' THEN 1 ELSE 0 END) AS with_email,
   SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND contact_basis<>'none' THEN 1 ELSE 0 END) AS basis_recorded,
   SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND (contact_email IS NULL OR trim(contact_email)='') THEN 1 ELSE 0 END) AS research_only,
   SUM(CASE WHEN contact_suppressed=0 AND status<>'disqualified' AND (source_url='' OR julianday(source_checked_at) IS NULL OR julianday(source_checked_at)<julianday('now','-90 days')) THEN 1 ELSE 0 END) AS needs_source_refresh
   FROM acquisition_prospects`).first<Counts>();
  const records=await env.DB.prepare(`SELECT p.id,p.organization_name,p.sector,p.state,p.source_url,p.source_checked_at,
    p.contact_email,p.contact_role,p.contact_basis,p.contact_address_source_url,
    p.contact_suppressed,p.status,p.verified_facts,
    EXISTS(SELECT 1 FROM acquisition_events ev WHERE ev.prospect_id=p.id
      AND ev.event_type IN ('unsubscribed','declined','bounce','provider_blocked')) AS has_opt_out,
    EXISTS(SELECT 1 FROM people person WHERE lower(person.email)=lower(p.contact_email)
      AND person.do_not_contact=1) AS person_blocked
   FROM acquisition_prospects p
   WHERE p.status NOT IN ('converted')
   ORDER BY
     CASE WHEN p.contact_suppressed=1 OR p.status='disqualified' THEN 5
     WHEN p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' AND p.contact_basis<>'none' THEN 0
     WHEN p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' THEN 1
     ELSE 2 END,
     p.updated_at DESC LIMIT 80`).all<Candidate>();
  if(!records.success)return respond({error:"Saved prospect research could not be checked."},503);
  const now=Date.now();
  const seen=new Set<string>(),items=[];
  for(const p of records.results??[]){
   if(!p.id||seen.has(p.id))continue;seen.add(p.id);
   const restricted=Number(p.contact_suppressed)===1||p.status==="disqualified"||Number(p.has_opt_out)===1||Number(p.person_blocked)===1;
   let sourceOk=false;try{const u=new URL(p.source_url);sourceOk=u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".");}catch{}
   const checkedAt=Date.parse(String(p.source_checked_at||""));
   const current=Number.isFinite(checkedAt)&&checkedAt<=now+86400000&&now-checkedAt<=91*86400000;
   const requiresRefresh=!sourceOk||!current;
   const email=typeof p.contact_email==="string"&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(p.contact_email.trim());
   const hasBasis=email&&p.contact_basis!=="none";
   const status=restricted?"hold":requiresRefresh?"refresh_source":hasBasis?"specific_contact_review":email?"contact_evidence":"research";
   items.push({id:p.id,organization_name:p.organization_name,sector:p.sector,state:p.state,
     status,source_url:sourceOk?p.source_url:null,source_checked_at:p.source_checked_at,
     contact_recorded:email,basis_recorded:hasBasis,
     note:restricted?"Do not contact":requiresRefresh?"Research team: refresh the public source":
       hasBasis?"Contact evidence exists; specific email eligibility still needs checking":
       email?"Research team: check contact source and relevance":"Research candidate; seek suitable contact details",
     // No raw research narrative, recipient email, personal name or arbitrary
     // 'verified_facts' field is exported into this simple owner list.
   });
  }
  return respond({ok:true,source:"current_production_crm",view:"automatic_research_triage",
    screened_at:new Date().toISOString(),counts:{total:Number(counts?.total||0),held:Number(counts?.held||0),
      with_email:Number(counts?.with_email||0),basis_recorded:Number(counts?.basis_recorded||0),
      research_only:Number(counts?.research_only||0),needs_source_refresh:Number(counts?.needs_source_refresh||0)},
    items,window_limit:80,all_records_counted:true,manual_fact_approval_needed_for_research:false,
    legal_send_clearance_verified:false,messages_sent:0,screening_is_not_independent_live_web_verification:true,
    explanation:"Routine research records enter the prospecting queue without owner fact approval. Source refresh, contact discovery and eligibility checks remain separate. This screen never approves marketing contact or sends messages."});
 }catch(e){
  console.error("Research screening unavailable",e instanceof Error?e.name:"unknown");
  return respond({error:"Saved prospect records are not available. No contacts were cleared."},503);
 }
};
