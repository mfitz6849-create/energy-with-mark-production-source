import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {evaluateCaseSpecificPublicationReview} from "../../acquisition-eligibility-review-policy.mjs";
import {normalizePublicUrl,normalizeEmail} from "../../acquisition-policy.mjs";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type Prospect={id:string;organization_name:string;contact_email:string|null;contact_role:string|null;contact_basis:string|null;contact_evidence:string|null;contact_address_source_url:string|null;contact_suppressed:number|null;campaign_id:string|null;status:string|null;idempotency_key:string|null;source_checked_at:string|null};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname))return reply({error:"Owner access required."},401);
 const actor=await requireOwner(request,env);
 if(!actor)return reply({error:"Owner access required."},401);
 if(request.headers.get("origin")!==url.origin)return reply({error:"The review must come from your signed-in business workspace."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return reply({error:"A JSON source review is required."},415);
 if(Number(request.headers.get("content-length")||0)>4500)return reply({error:"The review is too large."},413);
 let phase="reading_request";
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>4500)return reply({error:"The review is too large."},413);
  let input:unknown;
  try{input=JSON.parse(raw);}catch{return reply({error:"Invalid research review."},400);}
  phase="validating_review";
  const checked=evaluateCaseSpecificPublicationReview(input);
  if(!checked.ok)return reply({error:checked.error},400);
  const x=checked.value!;
  phase="reading_prospect";
  const p=await env.DB.prepare("SELECT id,organization_name,contact_email,contact_role,contact_basis,contact_evidence,contact_address_source_url,contact_suppressed,campaign_id,status,idempotency_key,source_checked_at FROM acquisition_prospects WHERE id=? LIMIT 1")
   .bind(x.id).first<Prospect>();
  if(!p)return reply({error:"The researched business is not in the live CRM."},404);
  if(p.idempotency_key?.startsWith("crm-reengagement:")||p.campaign_id||
     Number(p.contact_suppressed)!==0||!["researched","needs_permission"].includes(p.status||"")||p.contact_basis!=="none")
   return reply({error:"This business is held, already reviewed, or part of outreach. The original restrictions remain unchanged."},409);
  if(!normalizeEmail(p.contact_email)||!p.contact_role||p.contact_role.trim().length<3||
     !normalizePublicUrl(p.contact_address_source_url)||!p.contact_evidence?.includes("RESEARCH ONLY"))
   return reply({error:"First save a verified public contact, its role and original source. The research evidence is incomplete."},409);
  const dateParts=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const local=Object.fromEntries(dateParts.map(i=>[i.type,i.value]));
  const melbourneToday=Date.UTC(Number(local.year),Number(local.month)-1,Number(local.day));
  const age=Date.parse(p.source_checked_at||"");
  if(!Number.isFinite(age)||age>melbourneToday||melbourneToday-age>90*86400000)
   return reply({error:"The underlying business research source is outdated. Verify its facts again before approving any contact basis."},409);
  phase="checking_person_dnc";
  const held=await env.DB.prepare("SELECT 1 AS blocked FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1")
    .bind(p.contact_email).first<{blocked:number}>();
  if(held)return reply({error:"A matching person is on the do-not-contact list. No contact review can override that hold."},409);
  phase="checking_event_exclusions";
  const unsubscribed=await env.DB.prepare("SELECT 1 AS blocked FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','bounce','provider_blocked') LIMIT 1")
    .bind(p.id).first<{blocked:number}>();
  if(unsubscribed)return reply({error:"An unsubscribe, decline or provider hold is recorded. Keep the contact suppressed."},409);
  phase="checking_prior_draft";
  const draft=await env.DB.prepare("SELECT 1 AS existing_draft FROM acquisition_outreach_drafts WHERE prospect_id=? LIMIT 1")
    .bind(p.id).first();
  if(draft)return reply({error:"Outreach work already exists; an independent review is required before changing its recipient basis."},409);
  const previous=String(p.contact_evidence||"").slice(0,450);
  const basisEvidence=("Owner case-specific conspicuous-publication review "+x.checked+
    ". Original contact research: "+previous).slice(0,500);
  const savedAt=new Date().toISOString();
  const details=JSON.stringify({review:"conspicuous_publication_case_specific/v1",basis:"verified_business_relevance",
   original_contact_source:p.contact_address_source_url,original_evidence:previous,
   publication_checked_on:x.checked,planned_message_topic:x.topic,recipient_work_relevance:x.relevance,
   reasonable_publication_agreement_basis:x.agreement,no_solicitation_notice:false,
   owner_checked_suppression:true,sender_identity_unsubscribe_check_acknowledged:true,
   automatic_send:false,independent_legal_verification:false,owner_reported:true});
  const keyBytes=new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode([p.id,p.contact_email,p.contact_address_source_url,x.checked,x.topic,x.relevance].join("|"))));
  const key=Array.from(keyBytes,n=>n.toString(16).padStart(2,"0")).join("");
  phase="writing_evidence";
  const writes=await env.DB.batch([
   env.DB.prepare("UPDATE acquisition_prospects SET contact_basis='verified_business_relevance',contact_evidence=?,contact_expectation_evidence=?,contact_basis_checked_at=?,status='researched',updated_at=CURRENT_TIMESTAMP WHERE id=? AND contact_basis='none' AND campaign_id IS NULL AND contact_suppressed=0 AND contact_email=? AND contact_role IS NOT NULL AND contact_address_source_url=? AND status IN ('researched','needs_permission') AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id) AND NOT EXISTS(SELECT 1 FROM people person WHERE lower(person.email)=lower(acquisition_prospects.contact_email) AND person.do_not_contact=1) AND NOT EXISTS(SELECT 1 FROM acquisition_events ev WHERE ev.prospect_id=acquisition_prospects.id AND ev.event_type IN ('unsubscribed','declined','bounce','provider_blocked'))")
    .bind(basisEvidence,x.relevance,savedAt,p.id,p.contact_email,p.contact_address_source_url),
   env.DB.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) SELECT ?,id,'permission_reviewed',?,?,? ,?,'owner_reported' FROM acquisition_prospects WHERE id=? AND contact_basis='verified_business_relevance' AND contact_suppressed=0")
    .bind(crypto.randomUUID(),p.contact_address_source_url,details,"publication-review:"+key,actor.email,p.id)
  ]);
  if(!writes[0]?.success||Number(writes[0].meta?.changes)!==1||!writes[1]?.success)
   return reply({error:"The business record changed during review. The saved evidence must be checked before proceeding; no outreach was sent."},409);
  phase="verifying_saved_basis";
  const readback=await env.DB.prepare("SELECT contact_basis,contact_expectation_evidence,contact_suppressed,campaign_id FROM acquisition_prospects WHERE id=?")
   .bind(p.id).first<{contact_basis:string;contact_expectation_evidence:string;contact_suppressed:number;campaign_id:string|null}>();
  if(readback?.contact_basis!=="verified_business_relevance"||readback.contact_expectation_evidence!==x.relevance||
     Number(readback.contact_suppressed)!==0||readback.campaign_id)
   return reply({error:"The recorded consent-basis review could not be verified. No outreach was prepared."},503);
  return reply({ok:true,review_status:"case_specific_publication_basis_owner_recorded",
   research_only:false,independent_legal_certification:false,contact_ready_for_automatic_sending:false,
   message_sent:false,campaign_activated:false,draft_created:false,
   next:"Review the exact permitted message and the live sender/unsubscribe/suppression controls in the original guarded campaign workflow. An owner-recorded consent basis alone is not evidence of a sent message."});
 }catch(error){
  console.error("Owner publication consent review failed",error instanceof Error?error.name:"unknown");
  return reply({error:"The case-specific contact review could not be verified. No outreach was attempted.",diagnostic_phase:phase,diagnostic_code: String(error instanceof Error?error.message:error).match(/SQLITE_[A-Z_]+|D1_ERROR|SQL_ERROR|constraint failed/i)?.[0]||"unclassified"},503);
 }
};