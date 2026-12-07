import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {evaluateOutreachEligibility,createPersonalizedDraft} from "../../acquisition-policy.mjs";
import {usableSavedWhy} from "../../acquisition-why-policy.mjs";
import {withApprovedEmailSignature} from "../../owner-signature.mjs";

// Creates held drafts, NEVER sends mail. Sending still requires one or more
// exact owner-release events, current consent, exclusions and live Lark history.
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const fail=(message:string,status:number)=>json({error:message},status);
const name="EWM First Outreach — November 2026";
const id=()=>crypto.randomUUID();
async function dig(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");}
async function ownerOnly(request:Request,env:Env){return isOwnerApplicationHost(new URL(request.url).hostname)&&await requireOwner(request,env);}
const scope=(s:unknown)=>String(s||"").split(/\s+/).includes("mail:user_mailbox.message:send");
async function counts(env:Env){
 const [p,d,c,m]=await Promise.all([
  env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN contact_email IS NOT NULL AND trim(contact_email)<>'' THEN 1 ELSE 0 END) with_email,SUM(CASE WHEN contact_basis<>'none' AND contact_suppressed=0 AND status<>'disqualified' THEN 1 ELSE 0 END) basis_recorded,SUM(CASE WHEN contact_basis='none' AND contact_email IS NOT NULL AND trim(contact_email)<>'' AND contact_suppressed=0 THEN 1 ELSE 0 END) needs_basis FROM acquisition_prospects").first<Record<string,number|null>>(),
  env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN d.status='held' AND delivery.id IS NULL THEN 1 ELSE 0 END) held_without_attempt,SUM(CASE WHEN d.status='held' AND delivery.id IS NULL AND c.status='active' AND json_valid(d.eligibility_snapshot_json)=1 AND json_extract(d.eligibility_snapshot_json,'$.owner_approval_pending')=1 THEN 1 ELSE 0 END) pending_in_active_campaign,SUM(CASE WHEN d.status='review_ready' AND delivery.id IS NULL THEN 1 ELSE 0 END) released_without_attempt FROM acquisition_outreach_drafts d JOIN acquisition_campaigns c ON c.id=d.campaign_id LEFT JOIN acquisition_outreach_deliveries delivery ON delivery.draft_id=d.id").first<Record<string,number|null>>(),
  env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN channel='email' AND status='active' THEN 1 ELSE 0 END) active_email FROM acquisition_campaigns").first<Record<string,number|null>>(),
  env.DB.prepare("SELECT status,granted_scopes FROM lark_mail_connection WHERE id=1").first<{status:string;granted_scopes:string}>()
 ]);
 const n=(v:unknown)=>Number(v||0);
 return {prospects:n(p?.total),with_email:n(p?.with_email),basis_recorded:n(p?.basis_recorded),needs_basis:n(p?.needs_basis),
  drafts:n(d?.total),held_without_attempt:n(d?.held_without_attempt),pending_in_active_campaign:n(d?.pending_in_active_campaign),
  released_without_attempt:n(d?.released_without_attempt),campaigns:n(c?.total),active_email_campaigns:n(c?.active_email),
  lark_send_scope_recorded:Boolean(env.LARK_APP_SECRET&&m?.status==="connected"&&scope(m?.granted_scopes))};
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!(await ownerOnly(request,env)))return fail("Owner sign-in required.",401);
 try{
  const [summary,bases]=await Promise.all([
   counts(env),
   env.DB.prepare("SELECT p.id,p.campaign_id,p.source_type,p.contact_basis,p.source_checked_at,p.status,p.contact_email,p.contact_role,p.contact_evidence,p.contact_address_source_url,p.contact_expectation_evidence,p.contact_suppressed,p.crm_person_id,p.crm_opportunity_id,p.verified_facts,p.source_url,EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=p.id) AS has_draft FROM acquisition_prospects p WHERE p.contact_basis<>'none' AND p.contact_suppressed=0 AND p.status NOT IN ('disqualified','converted') ORDER BY p.created_at DESC LIMIT 250").all<Record<string,any>>()
  ]);

  // Read-only precise distinction: released drafts are not always different
  // prospects. A matching release is evidence of review, not a send guarantee.
  const [byCampaign,uniqueReleased]=await Promise.all([
   env.DB.prepare(`WITH reviewed AS (
    SELECT d.id,d.prospect_id,d.campaign_id,d.status,
      NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id) AS no_attempt,
      EXISTS(SELECT 1 FROM acquisition_events e
        WHERE e.idempotency_key='draft-release:'||d.id
          AND e.event_type='draft_prepared'
          AND json_valid(e.details_json)=1
          AND lower(json_extract(e.details_json,'$.body_sha256'))=lower(d.body_sha256)
      ) AS release_hash_match
    FROM acquisition_outreach_drafts d
   )
   SELECT c.id AS campaign_id,c.name AS campaign_name,c.status AS campaign_status,
    COUNT(DISTINCT CASE WHEN r.status='review_ready' AND r.no_attempt
      THEN r.id END) AS released_unattempted_drafts,
    COUNT(DISTINCT CASE WHEN r.status='review_ready' AND r.no_attempt
      THEN r.prospect_id END) AS unique_released_prospects,
    COUNT(DISTINCT CASE WHEN r.status='review_ready' AND r.no_attempt
      AND c.status='active' AND c.channel='email'
      AND p.contact_suppressed=0 AND p.status NOT IN ('disqualified','converted')
      AND p.contact_basis<>'none' AND p.contact_email IS NOT NULL
      AND trim(p.contact_email)<>'' AND r.release_hash_match
      THEN r.prospect_id END) AS structurally_approved_prospects,
    COUNT(DISTINCT CASE WHEN r.status='held' AND r.no_attempt
      THEN r.id END) AS held_unattempted_drafts
   FROM acquisition_campaigns c
   LEFT JOIN reviewed r ON r.campaign_id=c.id
   LEFT JOIN acquisition_prospects p ON p.id=r.prospect_id
   GROUP BY c.id,c.name,c.status ORDER BY unique_released_prospects DESC`).all(),
   env.DB.prepare(`SELECT COUNT(DISTINCT d.prospect_id) AS total FROM acquisition_outreach_drafts d
    WHERE d.status='review_ready'
     AND NOT EXISTS (SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id)`).first<{total:number}>()
  ]);
  const active=await env.DB.prepare("SELECT id,cta_url,channel,status FROM acquisition_campaigns WHERE channel='email' AND status='active' ORDER BY created_at ASC LIMIT 1").first<Record<string,any>>();
  const diag={candidates_scanned:0,already_has_draft:0,linked_elsewhere:0,unsupported_source_type:0,contact_evidence_incomplete:0,possible_new_drafts:0,unlinked_or_active:0};
  for(const p of bases.results||[]){
   diag.candidates_scanned++;
   if(p.has_draft){diag.already_has_draft++;continue;}
   if(p.campaign_id&&p.campaign_id!==active?.id){diag.linked_elsewhere++;continue;}
   if(p.source_type!=="public_business_source"){diag.unsupported_source_type++;continue;}
   diag.unlinked_or_active++;
   const evaluation=evaluateOutreachEligibility(p,active||{channel:"email",status:"active",id:"",cta_url:"https://energywithmark.com.au/"});
   if(!evaluation.eligible){diag.contact_evidence_incomplete++;continue;}
   diag.possible_new_drafts++;
  }
  return json({ok:true,observed_at:new Date().toISOString(),...summary,
   unique_released_prospects:Number(uniqueReleased?.total||0),
   readiness_by_campaign:(byCampaign.results||[]).map((row:any)=>({
    campaign_id:row.campaign_id,campaign_name:row.campaign_name,
    campaign_status:row.campaign_status,
    released_unattempted_drafts:Number(row.released_unattempted_drafts||0),
    unique_released_prospects:Number(row.unique_released_prospects||0),
    structurally_approved_prospects:Number(row.structurally_approved_prospects||0),
    held_unattempted_drafts:Number(row.held_unattempted_drafts||0)
   })),
   diagnostics:diag,read_only:true,
   caution:"This is preliminary qualification only. Actual preparation also checks inbox history, suppression, and safe personalised copy."});
 }
 catch{return fail("The live CRM campaign readiness could not be read.",503);}
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const owner=await ownerOnly(request,env);
 if(!owner)return fail("Owner sign-in required.",401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return fail("Use the signed-in Find More Customers page.",403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return fail("A JSON request is required.",415);
 if(Number(request.headers.get("content-length")||0)>700)return fail("Invalid preparation request.",413);
 let input:Record<string,unknown>;
 try{input=await request.json() as Record<string,unknown>;}catch{return fail("Invalid preparation request.",400);}
 if(!input||Object.keys(input).some(x=>!["action"].includes(x))||input.action!=="prepare_first_batch")return fail("Unsupported preparation action.",400);
 try{
  const ready=await counts(env);
  if(!ready.lark_send_scope_recorded)return json({ok:false,reason:"The existing Communications account works, but its acquisition send permission is not recorded in Production. No emails were prepared.",...ready},409);
  const named=await env.DB.prepare("SELECT * FROM acquisition_campaigns WHERE name=? AND channel='email' ORDER BY created_at DESC LIMIT 1").bind(name).first<Record<string,any>>();
  if(named&&["paused","complete"].includes(named.status))return fail("The November campaign was paused or completed. It will not be restarted automatically.",409);
  // Reuse the one already-active owner email campaign before creating another.
  const active=await env.DB.prepare("SELECT * FROM acquisition_campaigns WHERE channel='email' AND status='active' ORDER BY created_at ASC LIMIT 1").first<Record<string,any>>();
  const existing=(named?.status==="active"?named:active)||named;
  const plannedCampaign=existing||{id:id(),name,audience:"Australian businesses and community organisations",channel:"email",objective:"Offer a useful free review of business power costs without unverified savings claims",cta_url:"https://energywithmark.com.au/",status:"active"};
  const candidates=await env.DB.prepare("SELECT * FROM acquisition_prospects p WHERE p.contact_suppressed=0 AND p.status NOT IN ('disqualified','converted') AND p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' AND p.contact_basis<>'none' AND p.source_type='public_business_source' AND (p.campaign_id IS NULL OR p.campaign_id=?) AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=p.id) ORDER BY CASE WHEN p.sector='club' THEN 0 ELSE 1 END,p.source_checked_at DESC,p.created_at ASC LIMIT 150").bind(plannedCampaign.id).all<Record<string,any>>();
  let eligible=0,historyHeld=0,copyHeld=0,eligibilityHeld=0;const prepared:Array<{prospect:Record<string,any>;reason:string|null}>=[];
  for(const p of candidates.results||[]){
   if(prepared.length>=10)break;
   const evaluation=evaluateOutreachEligibility(p,plannedCampaign);
   if(!evaluation.eligible){eligibilityHeld++;continue;}
   eligible++;
   // Prevent use of records with a previous customer relationship, opt-out or older outreach.
   if(p.crm_person_id||p.crm_opportunity_id){historyHeld++;continue;}
   const [people,activity,history,prior]=await Promise.all([
    env.DB.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(p.contact_email).first(),
    env.DB.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent') LIMIT 1").bind(p.id).first(),
    env.DB.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=lower(?) OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) j WHERE lower(json_extract(j.value,'$.mail_address'))=lower(?))) LIMIT 1").bind(p.contact_email,p.contact_email).first(),
    env.DB.prepare("SELECT 1 FROM acquisition_outreach_deliveries WHERE prospect_id=? LIMIT 1").bind(p.id).first()
   ]);
   if(people||activity||history||prior){historyHeld++;continue;}
   let override:Record<string,unknown>={};
   const why=await env.DB.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=? AND event_type='research_logged' AND json_valid(details_json)=1 AND json_extract(details_json,'$.kind')='checked_outreach_reason_v1' ORDER BY rowid DESC LIMIT 1").bind(p.id).first<{details_json:string}>();
   if(why){try{const saved=usableSavedWhy(JSON.parse(why.details_json),p);if(!saved){copyHeld++;continue;}override={outreach_why_fact:saved.fact};}catch{copyHeld++;continue;}}
   try{
    createPersonalizedDraft({...p,...override},plannedCampaign,"https://energywithmark.com.au/api/acquisition-unsubscribe?token="+("A".repeat(43)));
    prepared.push({prospect:p,reason:typeof override.outreach_why_fact==="string"?override.outreach_why_fact:null});
   }catch{copyHeld++;}
  }
  if(!prepared.length){
   const problem=!(candidates.results||[]).length?
      "The available contact-basis records are already linked to another campaign, have existing drafts, or are not new public-source contacts.":
      copyHeld?copyHeld+" candidates need a usable source-backed personal fact.":historyHeld?
      historyHeld+" candidates are held because previous contact or customer records exist.":eligibilityHeld?
      eligibilityHeld+" candidates have incomplete or stale source/consent evidence.":"No further unsent messages are currently eligible for preparation.";
   return json({ok:true,prepared:0,reason:problem,eligible_reviewed:eligible,eligibility_held:eligibilityHeld,
    history_held:historyHeld,copy_held:copyHeld,source_candidates:(candidates.results||[]).length,...ready,no_mail_sent:true});
  }
  let campaign=existing;
  if(!campaign){
   const created=await env.DB.prepare("INSERT OR IGNORE INTO acquisition_campaigns(id,name,audience,channel,objective,cta_url,status,created_by) VALUES(?,?,?,'email',?,?,'active',?)").bind(plannedCampaign.id,plannedCampaign.name,plannedCampaign.audience,plannedCampaign.objective,plannedCampaign.cta_url,owner.email).run();
   if(Number(created.meta?.changes||0)!==1)return fail("The campaign could not be recorded.",409);
   campaign=plannedCampaign;
  }else if(campaign.status==="draft"){
   await env.DB.prepare("UPDATE acquisition_campaigns SET status='active',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='draft'").bind(campaign.id).run();
   campaign={...campaign,status:"active"};
  }
  let written=0;
  for(const item of prepared){
   const p=item.prospect;
   const tokenBytes=crypto.getRandomValues(new Uint8Array(32));
   const token=btoa(String.fromCharCode(...tokenBytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
   const url="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+encodeURIComponent(token);
   const copy=createPersonalizedDraft({...p,...(item.reason?{outreach_why_fact:item.reason}:{})},campaign,url);
   const signedBody=withApprovedEmailSignature(copy.body);
   if(!signedBody||signedBody.length>8000)continue;
   const draftId=id(),key="draft:"+p.id+":"+campaign.id,hash=await dig(signedBody),tokenHash=await dig(token);
   const writes=await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES(?,?)").bind(tokenHash,p.id),
    env.DB.prepare("INSERT OR IGNORE INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) VALUES(?,?,?,'email',?,?,?,'held',?,?,?)").bind(draftId,p.id,campaign.id,copy.subject,signedBody,JSON.stringify({...evaluateOutreachEligibility(p,campaign),owner_approval_pending:true,prepared_not_authorised_to_send:true,personalisation_quality:copy.quality}),hash,key,owner.email),
    env.DB.prepare("UPDATE acquisition_prospects SET campaign_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id IS NULL AND contact_suppressed=0").bind(campaign.id,p.id)
   ]);
   if(Number(writes[1]?.meta?.changes||0)===1)written++;
  }
  return json({ok:true,prepared:written,eligible_reviewed:eligible,history_held:historyHeld,copy_held:copyHeld,campaign_name:campaign.name,
   next:"Review full saved recipient and message before approval. Nothing was sent.",no_mail_sent:true});
 }catch(error){
  console.error("Acquisition launch preparation unavailable",error instanceof Error?error.name:"unknown");
  return fail("Could not confirm and prepare the first campaign emails. Existing sent mail was not changed.",503);
 }
};
