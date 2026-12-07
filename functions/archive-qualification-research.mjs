// Research decisions about archived prospects. This is not a legal consent
// approval, campaign activation, send-ready promotion, draft or email.
const KEY="archive-qualification:v1:";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY=/^intake-research-[0-9a-f]{32}$/i;
const OUTCOMES=new Set([
 "owner_case_review","role_relevance_unproven","role_unsuitable",
 "source_conflict","duplicate_identity_review","official_form_only",
 "historical_operator_unverified","customer_service_only","source_refresh_required"
]);
function safeUrl(v){try{const x=new URL(String(v||""));return x.protocol==="https:"&&!x.username&&!x.password&&x.hostname.includes(".")?x:null}catch{return null}}
function sameHost(a,b){
 const x=safeUrl(a),y=safeUrl(b);if(!x||!y)return false;
 const h=u=>u.hostname.toLowerCase().replace(/^www\./,"");
 return h(x)===h(y)||h(x).endsWith("."+h(y))||h(y).endsWith("."+h(x));
}
const num=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):0;
export function validateCaseAssessment(x,now=new Date()){
 if(!x||typeof x!=="object"||Array.isArray(x))return {ok:false,error:"Choose a research assessment."};
 if(Object.keys(x).some(k=>!["prospect_id","outcome","evidence_url","checked_on","reason"].includes(k)))
  return {ok:false,error:"Only exact research evidence fields are accepted."};
 const id=String(x.prospect_id||"").trim(),outcome=String(x.outcome||"");
 const source=safeUrl(x.evidence_url),reason=String(x.reason||"").trim();
 const day=String(x.checked_on||"").trim(),ms=Date.parse(day+"T00:00:00Z");
 const today=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(v=>[v.type,v.value]));
 const local=Date.UTC(+today.year,+today.month-1,+today.day);
 if(!(UUID.test(id)||LEGACY.test(id))||!OUTCOMES.has(outcome)||
   !source||reason.length<35||reason.length>480||
   !/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(ms)||
   new Date(ms).toISOString().slice(0,10)!==day||ms>local||local-ms>90*86400000)
  return {ok:false,error:"Research identifier, source, date, outcome or reasoning is incomplete."};
 return {ok:true,value:{id,outcome,url:source.toString(),checked_on:day,reason}};
}
export async function recordArchiveQualification(db,assessments,now=new Date()){
 if(!Array.isArray(assessments)||!assessments.length||assessments.length>20)
  return {ok:false,error:"Supply 1–20 case-specific research assessments.",status:400};
 const validated=assessments.map(x=>validateCaseAssessment(x,now)),seen=new Set();
 for(const r of validated){
  if(!r.ok)return {ok:false,error:r.error,status:400};
  if(seen.has(r.value.id))return {ok:false,error:"Duplicate prospect in this batch.",status:400};
  seen.add(r.value.id);
 }
 const decisions=[];let written=0,held=0;
 for(const {value:v} of validated){
  const p=await db.prepare(
   "SELECT id,organization_name,source_url,contact_address_source_url,contact_email,"+
   "contact_role,contact_basis,contact_suppressed,campaign_id,status,idempotency_key "+
   "FROM acquisition_prospects WHERE id=? LIMIT 1"
  ).bind(v.id).first();
  if(!p||p.campaign_id||p.contact_basis!=="none"||Number(p.contact_suppressed)===1||
   !["needs_permission","researched"].includes(p.status)||!sameHost(v.url,p.source_url)&&
   !sameHost(v.url,p.contact_address_source_url)){
    held++;decisions.push({id:v.id,stored:false,reason:"Existing record was changed, suppressed or source identity differs."});continue;
  }
  if(v.outcome==="owner_case_review"&&(!p.contact_email||!p.contact_role||!p.contact_address_source_url)){
    held++;decisions.push({id:v.id,stored:false,reason:"Owner-case review requires a recorded email, role and original contact-source evidence."});continue;
  }
  const details={kind:"archive_qualification_research_v1",outcome:v.outcome,
   evidence_source:v.url,source_checked_on:v.checked_on,reason:v.reason,
   original_record_id:p.id,original_key:p.idempotency_key,
   research_assistant_assessment:true,owner_attestation:false,
   marketing_consent_granted:false,legal_send_clearance:false,
   original_research_preserved:true,contact_basis_changed:false,
   campaign_assigned:false,draft_created:false,customer_email_sent:false};
  const w=await db.prepare(
   "INSERT OR IGNORE INTO acquisition_events "+
   "(id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) "+
   "SELECT ?,p.id,NULL,'research_logged',?,?,?,'system:archive_qualification_research','owner_reported' "+
   "FROM acquisition_prospects p WHERE p.id=? AND p.campaign_id IS NULL AND p.contact_basis='none' "+
   "AND p.contact_suppressed=0 AND p.status IN ('needs_permission','researched')"
  ).bind(crypto.randomUUID(),v.url,JSON.stringify(details),KEY+v.id,v.id).run();
  if(!w?.success){return {ok:false,error:"Assessment write incomplete; readback needed.",status:503,processed:decisions.length};}
  const added=num(w.meta?.changes);written+=added;decisions.push({id:v.id,outcome:v.outcome,stored:added===1,already_recorded:added===0});
 }
 return {ok:true,received:assessments.length,written,not_eligible:held,decisions,
  marketing_permissions_created:0,send_ready_created:0,customer_emails_sent:0};
}
export async function archiveQualificationSummary(db){
 const r=await db.prepare(
  "SELECT json_extract(e.details_json,'$.outcome') AS outcome,COUNT(*) AS n "+
  "FROM acquisition_events e JOIN acquisition_prospects p ON p.id=e.prospect_id "+
  "WHERE e.idempotency_key LIKE 'archive-qualification:v1:%' "+
  "AND json_valid(e.details_json)=1 AND p.campaign_id IS NULL GROUP BY outcome ORDER BY n DESC"
 ).all();
 if(!r.success)return {ok:false,error:"Qualification evidence unavailable",status:503};
 const byOutcome=Object.fromEntries((r.results||[]).map(x=>[x.outcome,num(x.n)]));
 return {ok:true,assessed:Object.values(byOutcome).reduce((a,b)=>a+b,0),by_outcome:byOutcome,
  send_ready_created:0,marketing_permission_granted:false,
  owner_confirmation_needed:num(byOutcome.owner_case_review||0),
  research_only:true};
}
