// Game On: source-backed finished EMAIL PREVIEWS from the existing hourly ChatGPT task.
// This does not change V1 contact-ready rules, does not authorise contact and never sends mail.
// Existing validateCompletedOutreach is reused verbatim; campaign sample emails are held
// until the owner approves their exact body hashes via the existing autopilot authority.
import {validateCompletedOutreach} from "./chatgpt-qualified-handoff.js";
import {reviewRecipientWhy} from "../../../functions/acquisition-why-policy.mjs";
import {evaluateOutreachEligibility} from "../../../functions/acquisition-policy.mjs";
import {policyPermitsProspect} from "../../../functions/campaign-autopilot-policy.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {melbourneDayStartUtc} from "../../../functions/melbourne-send-day.mjs";
import {campaignSendShare} from "./campaign-send-authority.js";
import {campaignMessage,renderCampaignMessage} from "../../../functions/campaign-message.mjs";
import {GAME_ON_CAMPAIGN_ID,effectiveCycle,localDay,checkPlan} from "../../../functions/campaign-directions.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUBJECT=/^EWM GAMEON OUTREACH PREVIEW V2 ([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const FROM="mark.fitzpatrick@classaenergy.com.au",TO="mark@energywithmark.com.au";
const CTA="https://energywithmark.com.au/";
const sha=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(value)))),b=>b.toString(16).padStart(2,"0")).join("");
const token=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
 .replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
async function currentPlan(env){
 if(!env.EWM_MEDIA)return null;
 const raw=await env.EWM_MEDIA.get("owner/campaign-direction/v1/current.json");
 if(!raw)return null;
 const p=await raw.json();
 return checkPlan(p)?null:p;
}
export function parseGameOnPreview(message,body){
 const match=SUBJECT.exec(String(message?.subject||""));
 if(!match)return {ok:false,ignore:true,reason:"not_gameon_preview"};
 if(String(message?.head_from?.mail_address||"").trim().toLowerCase()!==FROM||
  !Array.isArray(message?.to)||!message.to.some(x=>String(x?.mail_address||"").trim().toLowerCase()===TO))
  return {ok:false,reason:"incorrect_internal_sender_or_recipient"};
 const raw=String(body||"");
 if(!raw||new TextEncoder().encode(raw).length>24000)return {ok:false,reason:"invalid_packet_size"};
 let p;try{p=JSON.parse(raw)}catch{return {ok:false,reason:"invalid_packet_json"};}
 if(p?.schema!=="ewm-gameon-qualified-preview-v2"||!UUID.test(p.batch_id||"")||
  p.batch_id.toLowerCase()!==match[1].toLowerCase()||
  p.campaign_id!==GAME_ON_CAMPAIGN_ID||p.producer_checks_complete!==true||
  !Number.isInteger(p.instruction_revision)||!Array.isArray(p.contacts)||
  p.contacts.length<1||p.contacts.length>8)return {ok:false,reason:"invalid_gameon_contract"};
 return {ok:true,packet:p,batch_id:match[1].toLowerCase()};
}
export function inspectGameOnPreview(message,body,plan,now=new Date()){
 const parsed=parseGameOnPreview(message,body);
 if(!parsed.ok)return parsed;
 if(!plan||checkPlan(plan))return {ok:false,reason:"campaign_directions_unavailable"};
 if(parsed.packet.instruction_revision!==plan.revision)
  return {ok:false,reason:"stale_instruction_revision"};
 const today=localDay(now);
 const campaign=plan.campaigns.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 const cycle=campaign?effectiveCycle(campaign,today):null;
 if(!campaign||!["active","research"].includes(campaign.status)||!cycle||
  today<cycle.starts||today>=cycle.expires)
  return {ok:false,reason:"gameon_cycle_not_active"};
 if(!campaignMessage(campaign))
  return {ok:false,reason:"gameon_campaign_message_unavailable"};
 return {ok:true,packet:parsed.packet,batch_id:parsed.batch_id,campaign,
  contacts:parsed.packet.contacts.map(item=>({item,checked:validateCompletedOutreach(item,now)}))};
}
function findVerifiedWhy(item,p,now){
 const publicLabel=String(item?.public_evidence_type||"").toLowerCase();
 const validPublishedUrl=value=>{
  try{const u=new URL(String(value||"").trim());return u.protocol==="https:"&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
 };
 const mappedPublicLabel=/official|directory|public|first.party|association|council|contact|governing|provider|sport|club|government/i.test(publicLabel)&&
  validPublishedUrl(item?.source_url)&&validPublishedUrl(item?.email_source_url)&&String(item?.contact_evidence||"").trim().length>=4;
 const publicPacket=item?.source_verified_by_chatgpt===true&&item?.no_solicitation_statement_checked===true&&
  item?.recipient_role_relevance_confirmed===true&&
  (["official_website","first_party_contact_page"].includes(publicLabel)||mappedPublicLabel);
 const checkedDay=String(item?.why_checked_on||item?.checked_at||"").slice(0,10);
 const candidates=[];
 if(typeof item?.why_fact==="string"&&item.why_fact.trim())
  candidates.push({fact:item.why_fact,source:item.why_source_url||p.source_url,day:item.why_checked_on||"",fromOriginalWhy:false});
 if(publicPacket&&typeof item?.why==="string"&&item.why.trim())
  candidates.push({fact:item.why,source:p.source_url,day:item.checked_at||"",fromOriginalWhy:true});
 if(publicPacket&&typeof item?.role_relevance==="string"&&item.role_relevance.trim())
  candidates.push({fact:item.role_relevance.split(/[;.!?]/)[0].replace(/\s+/g," ").trim(),source:p.contact_address_source_url,day:checkedDay,fromOriginalWhy:false});
 const review=(fact,c)=>{
  const tested=reviewRecipientWhy({prospect_id:"00000000-0000-4000-8000-000000000001",fact,source_url:c.source,source_checked_on:String(c.day),checked_exact_source:true,confirmed_fact_not_guess:true,confirm_research_only:true},now);
  return tested.ok&&[p.source_url,p.contact_address_source_url].includes(tested.value.source_url)?tested.value:null;
 };
 for(const c of candidates){const valid=review(c.fact,c);if(valid)return valid;}
 for(const c of candidates.filter(c=>c.fromOriginalWhy)){
  const fact=c.fact.replace(/\b20\d{2}(?:[-–]\d{2,4})?\b/g,"").replace(/\s+/g," ").replace(/\s+([,.])/g,"$1").trim();
  if(fact!==c.fact){const valid=review(fact,c);if(valid)return valid;}
 }
 if(publicPacket&&p.sector==="club"){
  const valid=review("This sporting club has a published contact for its operations.",{source:p.contact_address_source_url,day:checkedDay});
  if(valid)return valid;
 }
 return null;
}
// No cumulative draft count limits finished send-ready prospects or active
// campaign draft preparation. The legacy maxTotal field is retained only for
// compatibility with historical approvals and the existing D1 schema.
// Autonomous writing remains rate-limited per Melbourne day. Authenticated
// owner-direct handoffs may fill the prepared queue independently of that rate.
// Actual outbound sending has its own daily limits and live safety checks.
export function withinApprovedDraftCapacity(usage,maxTotal,maxToday,ownerDirect=false){
 return ownerDirect||Number(usage?.today||0)<maxToday;
}
async function approvedTemplateScope(env,policy,campaign,plan,p,why,now,ownerDirect=false){
 if(!why||!plan||campaign?.status!=="active"||campaign?.sending!=="owner_approved_campaign_scope")return false;
 const db=env.DB;
 const live=await db.prepare("SELECT id,status,channel,objective,cta_url,created_by FROM acquisition_campaigns WHERE id=? LIMIT 1")
  .bind(GAME_ON_CAMPAIGN_ID).first();
 if(!live||!(campaignSendShare(plan,GAME_ON_CAMPAIGN_ID,live.created_by,now)>0)||
   !policyPermitsProspect(policy,p,live,now)||
   !evaluateOutreachEligibility({...p,contact_suppressed:0},live,now).eligible)return false;
 const maxTotal=Number(policy.max_new_drafts),maxToday=Number(policy.max_daily_drafts); // legacy maxTotal is policy metadata, not a cumulative queue limit
 if(!Number.isSafeInteger(maxTotal)||maxTotal<1||maxTotal>120||
    !Number.isSafeInteger(maxToday)||maxToday<1||maxToday>20)return false;
 const harm=await db.prepare("SELECT COUNT(*) AS n FROM acquisition_events WHERE campaign_id=? AND event_type IN ('unsubscribed','bounce','provider_blocked') AND occurred_at>=?")
  .bind(GAME_ON_CAMPAIGN_ID,policy.approved_at).first();
 if(Number(harm?.n||0)>=2)return false;
 const usage=await db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN datetime(created_at)>=datetime(?) THEN 1 ELSE 0 END) AS today FROM acquisition_outreach_drafts WHERE campaign_id=? AND created_by='system:campaign-autopilot'")
  .bind(melbourneDayStartUtc(now),GAME_ON_CAMPAIGN_ID).first();
 return withinApprovedDraftCapacity(usage,maxTotal,maxToday,ownerDirect);
}

// A saved root URL may be stored without a trailing slash, while normalised
// new source evidence includes one. Compare canonical *identical* URLs only.
function sameCanonicalSourceUrl(a,b){
 try{return new URL(String(a)).toString()===new URL(String(b)).toString();}
 catch{return false;}
}
// Reuse the exact existing club record. A verified earlier secretary address
// is retained; a blank address may be filled using the original completed V2
// source evidence. This function NEVER sends mail or changes approval policy.
async function reconcileExistingGameOn(env,existing,p,item,batchId,messageId,now,policy,campaign,plan,sourceRevision,ownerDirect=false){
 const db=env.DB;
 const sameOrg=String(existing.organization_name||"").trim().toLowerCase()===String(p.organization_name||"").trim().toLowerCase();
 const priorEmail=String(existing.contact_email||"").trim().toLowerCase();
 const assignedToGameOn=existing.campaign_id===GAME_ON_CAMPAIGN_ID;
 // Owner-direct packets carry current ChatGPT source, contact and role checks.
 // Reuse an exact-email record in this campaign or unassigned only when it has
 // no suppression, prior draft, delivery, or contact history.
 const directRefresh=ownerDirect&&(assignedToGameOn||existing.campaign_id==null)&&
  priorEmail===String(p.contact_email||"").trim().toLowerCase()&&existing.sector==="club"&&
  !["disqualified","converted"].includes(String(existing.status||""))&&Number(existing.contact_suppressed)===0;
 const directBlankRefresh=ownerDirect&&sameOrg&&existing.campaign_id==null&&!priorEmail&&
  ["business","club"].includes(String(existing.sector||""))&&existing.contact_basis==="none"&&
  existing.status==="needs_permission"&&Number(existing.contact_suppressed)===0;
 const caseSpecificUnassigned=existing.campaign_id==null&&
  String(existing.contact_evidence||"").startsWith("Owner case-specific conspicuous-publication review");
 const reviewedUnassigned=caseSpecificUnassigned&&
  existing.contact_basis==="verified_business_relevance"&&
  priorEmail===String(p.contact_email||"").trim().toLowerCase()&&existing.contact_role===p.contact_role&&
  existing.source_type==="public_business_source"&&sameCanonicalSourceUrl(existing.source_url,p.source_url)&&
  sameCanonicalSourceUrl(existing.contact_address_source_url,p.contact_address_source_url);
 if(!sameOrg||(!assignedToGameOn&&!reviewedUnassigned&&!directRefresh&&!directBlankRefresh)||
  (existing.sector!=="club"&&!directBlankRefresh)||
  (!directRefresh&&!directBlankRefresh&&existing.status!=="researched")||Number(existing.contact_suppressed)!==0){
  const why=!sameOrg?"organisation_identity_mismatch":
   existing.sector!=="club"?"outside_club_audience":
   existing.status!=="researched"&&!directBlankRefresh?"existing_prospect_not_researched":
   Number(existing.contact_suppressed)!==0?"contact_suppressed":
   !assignedToGameOn&&existing.campaign_id!=null?"already_in_other_campaign":
   existing.contact_basis!=="verified_business_relevance"?"contact_basis_not_reviewed":
   priorEmail!==String(p.contact_email||"").trim().toLowerCase()?"different_existing_email":
   existing.contact_role!==p.contact_role?"recipient_role_mismatch":
   existing.source_type!=="public_business_source"?"non_public_source_type":
   !sameCanonicalSourceUrl(existing.source_url,p.source_url)?"source_url_mismatch":
   !sameCanonicalSourceUrl(existing.contact_address_source_url,p.contact_address_source_url)?"contact_page_mismatch":
   !String(existing.contact_evidence||"").startsWith("Owner case-specific conspicuous-publication review")?"missing_specific_owner_review_evidence":
   "not_eligible_for_existing_reconciliation";
  return {status:"duplicate_or_suppressed",reason:why};
 }
 // A new packet cannot overwrite a saved case-specific permission review.
 if(caseSpecificUnassigned&&(!reviewedUnassigned||existing.status!=="researched"))
  return {status:"existing_held_case_specific_permission"};
 if(reviewedUnassigned){
  const permission=await db.prepare(
   "SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type='permission_reviewed' "+
   "AND json_valid(details_json)=1 AND json_extract(details_json,'$.review')='conspicuous_publication_case_specific/v1' "+
   "LIMIT 1").bind(existing.id).first();
  if(!permission)return {status:"existing_held_case_specific_permission"};
 }
 const fillMissing=assignedToGameOn&&!priorEmail&&existing.contact_basis==="none";
 if(!priorEmail&&!fillMissing&&!directRefresh&&!directBlankRefresh)return {status:"existing_contact_evidence_incomplete"};
 if(priorEmail&&existing.contact_basis!=="verified_business_relevance"&&!directRefresh&&!directBlankRefresh)return {status:"existing_contact_evidence_incomplete"};
 const target=(fillMissing||directBlankRefresh)?{...p,id:existing.id,organization_name:existing.organization_name,
   campaign_id:GAME_ON_CAMPAIGN_ID,contact_suppressed:0}:
   reviewedUnassigned?{...existing,campaign_id:GAME_ON_CAMPAIGN_ID}:existing;
 const email=String(target.contact_email||"").trim().toLowerCase();
 if(!email)return {status:"existing_contact_evidence_incomplete"};
 const [draft,blocked,person,mail,delivery,conflict]=await Promise.all([
  db.prepare("SELECT 1 FROM acquisition_outreach_drafts WHERE prospect_id=? LIMIT 1").bind(existing.id).first(),
  db.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent','consultation_booked') LIMIT 1").bind(existing.id).first(),
  db.prepare("SELECT 1 FROM people WHERE lower(email)=? AND do_not_contact=1 LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=? OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) v WHERE lower(json_extract(v.value,'$.mail_address'))=?)) LIMIT 1").bind(email,email).first(),
  db.prepare("SELECT 1 FROM acquisition_outreach_deliveries d JOIN acquisition_prospects p ON p.id=d.prospect_id WHERE lower(p.contact_email)=? AND d.status IN ('sent','uncertain','sending') LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM acquisition_prospects WHERE lower(contact_email)=? AND id<>? LIMIT 1").bind(email,existing.id).first()
 ]);
 if(draft||blocked||person||mail||delivery||conflict)
  return {status:"duplicate_or_suppressed",reason:
   draft?"draft_already_exists":blocked?"prior_decline_or_contact_event":
   person?"do_not_contact_person":mail?"existing_lark_mail_history":
   delivery?"prior_delivery_attempt":"different_prospect_same_email"};
 const why=findVerifiedWhy(item,p,now);
 if(!await approvedTemplateScope(env,policy,campaign,plan,target,why,now,ownerDirect))
  return {status:"existing_held_current_policy"};
 const unsubToken=token(),unsubscribe=CTA+"api/acquisition-unsubscribe?token="+unsubToken;
 let rendered;
 try{rendered=renderCampaignMessage(campaign,target,why.fact,unsubscribe)}
 catch{return {status:"existing_held_current_template"};}
 const body=withApprovedEmailSignature(rendered?.body||"");
 if(!body||body.length>8000||!body.includes(unsubscribe))return {status:"existing_held_current_template"};
 const hash=await sha(body),draftId=crypto.randomUUID();
 let updated;
 if(directRefresh&&!reviewedUnassigned){
  updated=await db.prepare("UPDATE acquisition_prospects SET contact_name=?,contact_role=?,website_url=?,state=?,source_type=?,source_url=?,source_checked_at=?,verified_facts=?,contact_basis=?,contact_evidence=?,contact_basis_checked_at=?,contact_address_source_url=?,contact_expectation_evidence=?,campaign_id=?,status='qualified',updated_at=CURRENT_TIMESTAMP WHERE id=? AND (campaign_id=? OR campaign_id IS NULL) AND status=? AND contact_suppressed=0 AND lower(contact_email)=? AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)")
   .bind(p.contact_name,p.contact_role,p.website_url,p.state,p.source_type,p.source_url,p.source_checked_at,p.verified_facts,
    p.contact_basis,p.contact_evidence,p.contact_basis_checked_at,p.contact_address_source_url,p.contact_expectation_evidence,
    GAME_ON_CAMPAIGN_ID,existing.id,existing.campaign_id,existing.status,email).run();
 }else if(directBlankRefresh){
  updated=await db.prepare("UPDATE acquisition_prospects SET contact_name=?,contact_email=?,contact_role=?,website_url=?,sector='club',state=?,source_type=?,source_url=?,source_checked_at=?,verified_facts=?,contact_basis=?,contact_evidence=?,contact_basis_checked_at=?,contact_address_source_url=?,contact_expectation_evidence=?,campaign_id=?,status='qualified',updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id IS NULL AND status='needs_permission' AND contact_suppressed=0 AND (contact_email IS NULL OR trim(contact_email)='') AND contact_basis='none' AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)")
   .bind(p.contact_name,p.contact_email,p.contact_role,p.website_url,p.state,p.source_type,p.source_url,p.source_checked_at,
    p.verified_facts,p.contact_basis,p.contact_evidence,p.contact_basis_checked_at,p.contact_address_source_url,
    p.contact_expectation_evidence,GAME_ON_CAMPAIGN_ID,existing.id).run();
 }else if(fillMissing){
  updated=await db.prepare("UPDATE acquisition_prospects SET contact_name=?,contact_email=?,contact_role=?,website_url=?,state=?,source_type=?,source_url=?,source_checked_at=?,verified_facts=?,contact_basis=?,contact_evidence=?,contact_basis_checked_at=?,contact_address_source_url=?,contact_expectation_evidence=?,status='qualified',updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id=? AND status='researched' AND contact_suppressed=0 AND (contact_email IS NULL OR trim(contact_email)='') AND contact_basis='none' AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)")
   .bind(target.contact_name,target.contact_email,target.contact_role,target.website_url,target.state,target.source_type,
     target.source_url,target.source_checked_at,target.verified_facts,target.contact_basis,target.contact_evidence,
     target.contact_basis_checked_at,target.contact_address_source_url,target.contact_expectation_evidence,
     existing.id,GAME_ON_CAMPAIGN_ID).run();
 }else if(reviewedUnassigned){
  updated=await db.prepare(
   "UPDATE acquisition_prospects SET campaign_id=?,status='qualified',updated_at=CURRENT_TIMESTAMP "+
   "WHERE id=? AND campaign_id IS NULL AND status='researched' AND sector='club' "+
   "AND contact_suppressed=0 AND lower(contact_email)=? AND contact_role=? "+
   "AND contact_basis='verified_business_relevance' AND source_type='public_business_source' "+
   "AND source_url=? AND contact_address_source_url=? "+
   "AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id) "+
   "AND EXISTS(SELECT 1 FROM acquisition_events ev WHERE ev.prospect_id=acquisition_prospects.id "+
   "AND ev.event_type='permission_reviewed' AND json_valid(ev.details_json)=1 "+
   "AND json_extract(ev.details_json,'$.review')='conspicuous_publication_case_specific/v1')")
   .bind(GAME_ON_CAMPAIGN_ID,existing.id,email,existing.contact_role,
    existing.source_url,existing.contact_address_source_url).run();
 }else{
  updated=await db.prepare("UPDATE acquisition_prospects SET status='qualified',updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id=? AND status='researched' AND contact_suppressed=0 AND lower(contact_email)=? AND contact_basis='verified_business_relevance' AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)")
   .bind(existing.id,GAME_ON_CAMPAIGN_ID,email).run();
 }
 if(!updated?.success||Number(updated?.meta?.changes)!==1)return {status:"duplicate_or_conflict"};
 const snapshot={owner_approval_pending:false,approved_campaign_policy:policy.campaign_id,
  template_version:policy.template_version,source_specific_reason:why.fact,
  source_checked_url:why.source_url,send_requires_live_recheck:true,
  email_message_revision:rendered.revision,source_transfer_batch:batchId,
  source_message_id:messageId,original_instruction_revision:sourceRevision,
  verified_via_current_campaign_rules:true,reused_existing_prospect:true,
  original_case_specific_permission_review:reviewedUnassigned,
  preserved_existing_contact_email:!fillMissing};
 const sql=[
  db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES (?,?)")
   .bind(await sha(unsubToken),existing.id),
  db.prepare("INSERT OR IGNORE INTO acquisition_outreach_drafts (id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) VALUES (?,?,?,'email',?,?,?,?,?,?,?)")
   .bind(draftId,existing.id,GAME_ON_CAMPAIGN_ID,rendered.subject,body,JSON.stringify(snapshot),
    "review_ready",hash,"gameon-preview:"+await sha(email),"system:campaign-autopilot"),
  db.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by) VALUES (?,?,?,'research_logged',?,?,?,'system:chatgpt-gameon-preview')")
   .bind(crypto.randomUUID(),existing.id,GAME_ON_CAMPAIGN_ID,why.source_url,
    JSON.stringify({kind:"checked_outreach_reason_v1",research_only:true,marketing_permission_granted:false,
     owner_checked:false,automation_source_verified:true,source_verification_method:"official_webpage",
     fact:why.fact,source_url:why.source_url,source_checked_on:why.source_checked_on,
     original_instruction_revision:sourceRevision,source_transfer_batch:batchId}),
    "gameon-source-why:"+await sha(email)),
  db.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by) VALUES (?,?,?,'draft_prepared','owner_reported',?,?,?,'system:campaign-autopilot')")
   .bind(crypto.randomUUID(),existing.id,GAME_ON_CAMPAIGN_ID,draftId,
    JSON.stringify({review_action:"campaign_policy_auto_release",body_sha256:hash,
     policy_campaign_id:policy.campaign_id,template_version:policy.template_version,
     original_instruction_revision:sourceRevision,source_transfer_batch:batchId,
     verified_via_current_campaign_rules:true,reused_existing_prospect:true,
     original_case_specific_permission_review:reviewedUnassigned,not_a_provider_send:true}),
    "draft-release:"+draftId)
 ];
 const results=await db.batch(sql);
 if(results.some(r=>r?.success===false)||Number(results[1]?.meta?.changes)!==1||
   Number(results[3]?.meta?.changes)!==1)return {status:"existing_draft_write_unverified"};
 return {status:"approved_draft_created",existing_reconciled:true,reused_existing_contact:!fillMissing};
}

async function one(env,item,messageId,batchId,now,policy,campaign,validated=null,plan=null,sourceRevision=null,ownerDirect=false){
 // Frozen existing V1 validator is the authoritative CONTACT-READY check.
 const checked=validated||validateCompletedOutreach(item,now);
 if(!checked.ok)return {status:"held",reason:checked.reason};
 const p=checked.prospect;
 // Campaign audience is one sector ("club"), but this is NOT another
 // prospect evidence prerequisite: it only prevents cross-campaign misrouting.
 if(p.sector!=="club")return {status:"held",reason:"outside_gameon_club_audience"};
 const email=p.contact_email,db=env.DB;
 const [existing,person,mail,prior]=await Promise.all([
  db.prepare("SELECT * FROM acquisition_prospects WHERE lower(contact_email)=? OR lower(trim(organization_name))=lower(trim(?)) LIMIT 1").bind(email,p.organization_name).first(),
  db.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=? OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) v WHERE lower(json_extract(v.value,'$.mail_address'))=?)) LIMIT 1").bind(email,email).first(),
  db.prepare("SELECT 1 FROM acquisition_outreach_deliveries d JOIN acquisition_prospects p ON p.id=d.prospect_id WHERE lower(p.contact_email)=? AND d.status IN ('sent','uncertain','sending') LIMIT 1").bind(email).first()
 ]);
 if(person||mail||prior)return {status:"duplicate_or_suppressed",reason:person?"do_not_contact_person":mail?"existing_lark_mail_history":"prior_delivery_attempt"};
  if(existing)return await reconcileExistingGameOn(env,existing,p,item,batchId,messageId,now,policy,campaign,plan,sourceRevision,ownerDirect);
 // A producer-qualified handoff must never silently become research-only
 // or a held sample. If current standing campaign authority is unavailable,
 // retain the completed packet for retry without inserting a false ready record.
 const why=findVerifiedWhy(item,p,now);
 if(!why)return {status:"held",reason:"producer_verified_first_party_fact_missing"};
 const autoEligible=await approvedTemplateScope(env,policy,campaign,plan,p,why,now,ownerDirect);
 if(!autoEligible)return {status:"held",reason:"current_gameon_campaign_authorisation_unavailable"};
 const prospectId=crypto.randomUUID(),draftId=crypto.randomUUID();
 const sql=[];
 sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_prospects
  (id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_basis_checked_at,contact_address_source_url,contact_expectation_evidence,campaign_id,status,contact_suppressed,qualification_score,idempotency_key,created_by)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'qualified',0,0,?,?)`)
  .bind(prospectId,p.organization_name,p.contact_name,email,p.contact_role,p.website_url,"club",p.state,
   p.source_type,p.source_url,p.source_checked_at,p.verified_facts,"",p.contact_basis,p.contact_evidence,
   p.contact_basis_checked_at,p.contact_address_source_url,p.contact_expectation_evidence,
   GAME_ON_CAMPAIGN_ID,"gameon-contact:"+await sha(email),"system:chatgpt-gameon-preview"));
 if(why){
  sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_events
   (id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by)
   VALUES (?,?,?,'research_logged',?,?,?,'system:chatgpt-gameon-preview')`)
   .bind(crypto.randomUUID(),prospectId,GAME_ON_CAMPAIGN_ID,why.source_url,
    JSON.stringify({kind:"checked_outreach_reason_v1",research_only:true,marketing_permission_granted:false,
     owner_checked:false,automation_source_verified:true,source_verification_method:"official_webpage",
     fact:why.fact,source_url:why.source_url,source_checked_on:why.source_checked_on,
     original_instruction_revision:sourceRevision,source_transfer_batch:batchId}),
    "gameon-source-why:"+await sha(email)));
 }
 const secret=token(),unsub=CTA+"api/acquisition-unsubscribe?token="+secret;
 let rendered;
 try{rendered=renderCampaignMessage(campaign,p,autoEligible?why.fact:p.verified_facts,unsub)}
 catch{}
 const body=withApprovedEmailSignature(rendered?.body||""),subject=rendered?.subject;
 if(!body||body.length>8000||!body.includes(unsub))
  return {status:"held",reason:"current_gameon_copy_incomplete"};
 const digest=await sha(body);
 sql.push(db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES (?,?)")
  .bind(await sha(secret),prospectId));
 const snapshot=autoEligible?{
  owner_approval_pending:false,approved_campaign_policy:policy.campaign_id,
  template_version:policy.template_version,source_specific_reason:why.fact,
  source_checked_url:why.source_url,send_requires_live_recheck:true,
  email_message_revision:rendered.revision,source_transfer_batch:batchId,
  source_message_id:messageId,original_instruction_revision:sourceRevision,
  verified_via_current_campaign_rules:true
 }:{
  owner_approval_pending:true,campaign:"Game On Round 2",source_transfer_batch:batchId,
  source_message_id:messageId,original_instruction_revision:sourceRevision,
  evidence_requirements:"same_as_existing_v1",no_send_authority:true
 };
 sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_outreach_drafts
  (id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by)
  VALUES (?,?,?,'email',?,?,?,?,?,?,?)`)
  .bind(draftId,prospectId,GAME_ON_CAMPAIGN_ID,subject,body,JSON.stringify(snapshot),
   autoEligible?"review_ready":"held",digest,"gameon-preview:"+await sha(email),
   autoEligible?"system:campaign-autopilot":"system:chatgpt-gameon-preview"));
 if(autoEligible){
  sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_events
   (id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by)
   VALUES (?,?,?,'draft_prepared','owner_reported',?,?,?,'system:campaign-autopilot')`)
   .bind(crypto.randomUUID(),prospectId,GAME_ON_CAMPAIGN_ID,draftId,
    JSON.stringify({review_action:"campaign_policy_auto_release",body_sha256:digest,
     policy_campaign_id:policy.campaign_id,template_version:policy.template_version,
     original_instruction_revision:sourceRevision,source_transfer_batch:batchId,
     verified_via_current_campaign_rules:true,not_a_provider_send:true}),
    "draft-release:"+draftId));
 }
 const results=await db.batch(sql);
 if(results.some(x=>x?.success===false)||Number(results[0]?.meta?.changes||0)!==1||
   (autoEligible&&Number(results[results.length-1]?.meta?.changes||0)!==1))
  return {status:"duplicate_or_conflict"};
 // Only the live owner-approved campaign policy creates the exact body-hash release.
 return {status:autoEligible?"approved_draft_created":"sample_held_for_owner",has_verified_why:!!why};
}
export async function processGameOnOutreachPreviews(env,messages,bodyText,now=new Date()){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",prepared:0};
 if(!env.DB?.prepare||!env.EWM_MEDIA)return {status:"storage_unavailable",prepared:0};
 const matches=(messages||[]).slice(0,100).filter(m=>SUBJECT.test(String(m?.subject||""))).slice(0,3);
 if(!matches.length)return {status:"no_gameon_previews",prepared:0};
 const plan=await currentPlan(env),campaign=plan?.campaigns?.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 const today=localDay(now),cycle=campaign?effectiveCycle(campaign,today):null;
 if(!campaign||!["active","research"].includes(campaign.status)||!cycle||
  today<cycle.starts||today>=cycle.expires)return {status:"gameon_cycle_not_active",prepared:0};
 let policy=null,prepared=0,held=0,duplicates=0,auto=0;
 try{policy=await env.DB.prepare("SELECT * FROM ewm_campaign_autopilot WHERE campaign_id=? LIMIT 1").bind(GAME_ON_CAMPAIGN_ID).first()}catch{}
 // The campaign row can be active to hold examples; the sender has a separate
 // explicit authorisation gate and may not send ANY Game On draft until approved.
 await env.DB.prepare(`INSERT OR IGNORE INTO acquisition_campaigns
  (id,name,audience,channel,objective,cta_url,status,created_by)
  VALUES (?,?,'Australian community sporting clubs and facility owners','email',?,?,'active','system:gameon-research-preparation')`)
  .bind(GAME_ON_CAMPAIGN_ID,"Game On — Round 2 energy preparation",
   "Early energy review for Australian community sporting clubs",CTA).run();
 for(const message of matches){
  const parsed=inspectGameOnPreview(message,bodyText(message),plan,now);
  if(!parsed.ok){held++;continue}
  for(const {item,checked} of parsed.contacts){
   if(!checked.ok){held++;continue}
   try{
    const r=await one(env,item,String(message.message_id||""),parsed.batch_id,now,policy,parsed.campaign,checked,plan,parsed.packet.instruction_revision);
    if(r.status==="sample_held_for_owner")prepared++;
    else if(r.status==="approved_draft_created")auto++;
    else if(r.status==="duplicate_or_suppressed"||r.status==="duplicate_or_conflict")duplicates++;
    else held++;
   }catch(error){held++;console.error("Game On preview record held",error instanceof Error?error.name:"unknown")}
  }
 }
 return {status:"gameon_finished_handoffs_processed",prepared,auto_qualified:auto,duplicates,held,external_emails_sent:0,
  note:"Only completed, producer-qualified contacts create approved drafts. The sender independently rechecks current suppressions, history and campaign authority before external delivery."};
}


// Owner-authenticated, quota-independent intake of a completed Game On V2 packet.
// The Pages route must enforce Access owner identity and same origin. It does NOT
// claim the message was fetched by the Lark API and cannot send external email.
export function validateOwnerDirectGameOnPacket(packet){
 if(!packet||typeof packet!=="object"||Array.isArray(packet)||
  packet.schema!=="ewm-gameon-qualified-preview-v2"||
  !UUID.test(String(packet.batch_id||""))||
  packet.campaign_id!==GAME_ON_CAMPAIGN_ID||
  packet.producer_checks_complete!==true||
  !Number.isInteger(packet.instruction_revision)||
  !Array.isArray(packet.contacts)||packet.contacts.length<1||packet.contacts.length>8)
  return {ok:false,reason:"invalid_gameon_contract"};
 if(packet.source_batch_id!==undefined&&!UUID.test(String(packet.source_batch_id)))
  return {ok:false,reason:"invalid_source_batch_id"};
 return {ok:true,batch_id:packet.batch_id.toLowerCase()};
}

export async function importOwnerDirectGameOnPreview(env,packet,now=new Date()){
 const validation=validateOwnerDirectGameOnPacket(packet);
 if(!validation.ok)return {status:validation.reason,prepared:0,auto_qualified:0,duplicates:0,held:0};
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",prepared:0};
 if(!env?.DB?.prepare||!env?.EWM_MEDIA)return {status:"storage_unavailable",prepared:0};
 const plan=await currentPlan(env);
 if(!plan||checkPlan(plan))return {status:"campaign_directions_unavailable",prepared:0};
 // Accept only the exact historical revision-13 to current revision-14 recovery.
 // Preserve the original source revision; never alter or auto-approve old copy.
 const legacyRecovery=plan.revision===14&&packet.instruction_revision===13;
 if(packet.instruction_revision!==plan.revision&&!legacyRecovery)
  return {status:"stale_instruction_revision",current_revision:plan.revision,prepared:0};
 const campaign=plan.campaigns.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 const today=localDay(now),cycle=campaign?effectiveCycle(campaign,today):null;
 if(!campaign||!["active","research"].includes(campaign.status)||!cycle||
   today<cycle.starts||today>=cycle.expires||!campaignMessage(campaign))
  return {status:"gameon_campaign_not_active",prepared:0};
 const policy=await env.DB.prepare(
  "SELECT * FROM ewm_campaign_autopilot WHERE campaign_id=? LIMIT 1"
 ).bind(GAME_ON_CAMPAIGN_ID).first();
 // The campaign policy is checked in one(); this route grants no authority.
 let prepared=0,auto=0,duplicates=0,held=0;
 const decisions=[];
 const provenance="owner-direct-gameon:"+(packet.source_batch_id||validation.batch_id);
 for(const item of packet.contacts){
  const verified=validateCompletedOutreach(item,now);
  if(!verified.ok){held++;decisions.push({business:item?.business||"",email:item?.email||"",status:"held",reason:verified.reason});continue;}
  let result;
  try{result=await one(env,item,provenance,validation.batch_id,now,policy,campaign,verified,plan,packet.instruction_revision,true)}
  catch(error){
   console.error("gameon_owner_direct_contact_held",error instanceof Error?error.name:"unknown",error instanceof Error?String(error.message).slice(0,240):"");
   result={status:"held",reason:"validation_or_storage_failure: "+(error instanceof Error?String(error.message).slice(0,180):"unknown")};
  }
  decisions.push({business:item?.business||"",email:item?.email||"",status:result.status,reason:result.reason||null});
  if(result.status==="sample_held_for_owner")prepared++;
  else if(result.status==="approved_draft_created")auto++;
  else if(result.status==="duplicate_or_suppressed"||result.status==="duplicate_or_conflict")duplicates++;
  else held++;
 }
 return {status:"owner_direct_gameon_processed",batch_id:validation.batch_id,
  prepared,auto_qualified:auto,duplicates,held,decisions,
  source_instruction_revision:packet.instruction_revision,current_instruction_revision:plan.revision,
  legacy_recovery:legacyRecovery,external_emails_sent:0,
  note:"No Lark API used and no external message sent. Existing policy, consent, suppression, and sender checks remain mandatory."};
}
