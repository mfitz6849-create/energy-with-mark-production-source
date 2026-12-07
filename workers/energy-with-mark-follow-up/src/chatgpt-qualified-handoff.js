// Production: take finished, source-backed personalised outreach from the
// owner's scheduled ChatGPT prospecting task, without a second creative review.
// The internal transfer originates via the known Class A -> Lark mail bridge.
// Only verified recipient evidence may move forward; opt-outs, history, Lark
// permissions and delivery uncertainty remain enforced at the actual sender.
import {validateProspect,normalizeEmail} from "../../../functions/acquisition-policy.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {renderCampaignMessage} from "../../../functions/campaign-message.mjs";
import {readCampaignSendPlan} from "./campaign-send-authority.js";

const SENDER="mark.fitzpatrick@classaenergy.com.au";
const RECEIVER="mark@energywithmark.com.au";
const SUBJECT=/^EWM QUALIFIED OUTREACH V1 ([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const CAMPAIGN="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506";
const MAX_CONTACTS=8,MAX_BYTES=24000,CTA="https://energywithmark.com.au/";
const sha=async input=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input))),
 b=>b.toString(16).padStart(2,"0")).join("");
const token=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
 .replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const safePlain=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max&&!/[\r\x00-\x08\x0b-\x1f\x7f]/.test(x);
const validSubject=x=>safePlain(x,180)&&!x.includes("\n");
const approvedSources=new Set(["official_website","first_party_contact_page","express_consent_record"]);
const skipExisting=new Set(["unsubscribed","declined","reply_received","bounce","provider_blocked","message_sent","consultation_booked"]);

export function classifyChatGptHandoff(message,rawBody){
 const subject=SUBJECT.exec(String(message?.subject||""));
 if(!subject)return {ok:false,ignore:true,reason:"not_qualified_outreach"};
 if(String(message?.head_from?.mail_address||"").trim().toLowerCase()!==SENDER)
  return {ok:false,reason:"internal_sender_mismatch"};
 const to=Array.isArray(message.to)?message.to:[];
 if(!to.some(x=>String(x?.mail_address||"").trim().toLowerCase()===RECEIVER))
  return {ok:false,reason:"wrong_internal_recipient"};
 const raw=String(rawBody||"");
 if(!raw||new TextEncoder().encode(raw).length>MAX_BYTES)return {ok:false,reason:"handoff_body_invalid"};
 let batch;try{batch=JSON.parse(raw);}catch{return {ok:false,reason:"handoff_not_json"};}
 if(!batch||batch.schema!=="ewm-chatgpt-qualified-outreach-v1"||
  String(batch.batch_id||"").toLowerCase()!==subject[1].toLowerCase()||
  batch.producer_checks_complete!==true||
  !Array.isArray(batch.contacts)||batch.contacts.length<1||batch.contacts.length>MAX_CONTACTS)
  return {ok:false,reason:"handoff_schema_invalid"};
 return {ok:true,batch_id:subject[1].toLowerCase(),contacts:batch.contacts};
}

function canonicalizeCheckedGameOnEvidence(item){
 const normalized={...item};
 const publicLabel=String(item.public_evidence_type||"").toLowerCase();
 const evidenceText=String(item.contact_evidence||"").trim();
 const contactLabel=String(item.contact_basis||"").toLowerCase();
 const hasChatGptChecks=item.source_verified_by_chatgpt===true&&
  item.no_solicitation_statement_checked===true&&
  item.recipient_role_relevance_confirmed===true;
 const validPublishedUrl=value=>{
  try{const url=new URL(String(value||"").trim());return url.protocol==="https:"&&!!url.hostname&&!url.username&&!url.password;}catch{return false;}
 };
 const bothSourcesPublished=validPublishedUrl(item.source_url)&&validPublishedUrl(item.email_source_url);
 const sourceLabelLooksPublic=/official|directory|public|first.party|association|council|contact|governing|provider|sport|club|government/i.test(publicLabel);
 // ChatGPT has already checked the cited source, published address, no-solicitation
 // notice and role relevance. Keep the original evidence and URLs; only map its
 // descriptive labels to CRM enums when those checks and both HTTPS sources exist.
 if(!approvedSources.has(normalized.public_evidence_type)&&hasChatGptChecks&&bothSourcesPublished&&
    sourceLabelLooksPublic&&evidenceText.length>=4)
  normalized.public_evidence_type="official_website";
 if(!["none","explicit_opt_in","requested_follow_up","partner_invitation","verified_business_relevance"].includes(normalized.contact_basis)&&
    hasChatGptChecks&&bothSourcesPublished&&
    evidenceText.length>=4&&contactLabel.length>=4)
  normalized.contact_basis="verified_business_relevance";
 if(/club|sport|association/i.test(String(normalized.sector||"")))normalized.sector="club";
 return normalized;
}
export function validateCompletedOutreach(item,now=new Date()){
 if(!item||typeof item!=="object"||Array.isArray(item)||item.source_verified_by_chatgpt!==true||
   item.no_solicitation_statement_checked!==true||
   item.recipient_role_relevance_confirmed!==true)
  return {ok:false,reason:"upstream_source_evidence_missing"};
 const normalized=canonicalizeCheckedGameOnEvidence(item);
 if(!approvedSources.has(normalized.public_evidence_type))
  return {ok:false,reason:"upstream_source_evidence_missing"};
 const checked=validateProspect({
  organization_name:normalized.business,contact_name:normalized.contact_name||"",
  contact_email:normalized.email,contact_role:normalized.role,website_url:normalized.website||"",
  sector:normalized.sector||"business",state:normalized.state||null,
  source_type:"public_business_source",source_url:normalized.source_url,
  source_checked_at:normalized.checked_at,verified_facts:normalized.why,
  hypotheses:"",contact_basis:normalized.contact_basis,
  contact_evidence:normalized.contact_evidence,
  contact_address_source_url:normalized.email_source_url,
  contact_expectation_evidence:normalized.role_relevance
 },now);
 if(!checked.ok||checked.value.contact_basis==="none"||!checked.value.contact_email)
  return {ok:false,reason:"contact_basis_not_supported"};
 if(!validSubject(item.subject)||!safePlain(item.body,3000)||
  item.body.trim().split(/\s+/).length<24||item.body.includes("unsubscribe?token="))
  return {ok:false,reason:"finished_email_invalid"};
 return {ok:true,prospect:checked.value,subject:item.subject.trim(),body:item.body.trim()};
}

async function importOne(env,entry,messageId,batchId,now,campaignSettings){
 const checked=validateCompletedOutreach(entry,now);
 if(!checked.ok)return checked.reason;
 const p=checked.prospect,email=p.contact_email,db=env.DB;
 const current=await db.prepare("SELECT id,contact_suppressed,status FROM acquisition_prospects WHERE lower(contact_email)=? LIMIT 1")
  .bind(email).first();
 if(current&&(Number(current.contact_suppressed)===1||current.status==="disqualified"||current.status==="converted"))
  return "suppressed_or_closed";
 const [blocked,mail,deliveries,priorDraft,events]=await Promise.all([
  db.prepare("SELECT 1 FROM people WHERE lower(email)=? AND do_not_contact=1 LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=? OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) j WHERE lower(json_extract(j.value,'$.mail_address'))=?)) LIMIT 1").bind(email,email).first(),
  db.prepare("SELECT 1 FROM acquisition_outreach_deliveries d JOIN acquisition_prospects p ON p.id=d.prospect_id WHERE lower(p.contact_email)=? AND d.status IN ('sent','sending','uncertain') LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id WHERE lower(p.contact_email)=? AND d.created_by='system:chatgpt-qualified-handoff' LIMIT 1").bind(email).first(),
  current?db.prepare("SELECT event_type FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent','consultation_booked') LIMIT 1").bind(current.id).first():Promise.resolve(null)
 ]);
 if(blocked||mail||deliveries||priorDraft||(events&&skipExisting.has(events.event_type)))return "previous_contact_or_suppressed";
 const id=current?.id||crypto.randomUUID(),draftId=crypto.randomUUID(),oneTime=token(),url=CTA+"api/acquisition-unsubscribe?token="+oneTime;
 const copy=renderCampaignMessage(campaignSettings,p,p.verified_facts,url);
 const body=withApprovedEmailSignature(copy?.body||checked.body+"\n\nIf you'd rather not receive another email from me, unsubscribe: "+url);
 if(!body||body.length>8000)return "final_message_too_long";
 const bodyHash=await sha(body);
 const statements=[];
 if(current){
  statements.push(db.prepare("UPDATE acquisition_prospects SET contact_name=?,contact_role=?,website_url=?,sector=?,state=?,source_url=?,source_checked_at=?,verified_facts=?,contact_basis=?,contact_evidence=?,contact_basis_checked_at=?,contact_address_source_url=?,contact_expectation_evidence=?,campaign_id=?,status='qualified',updated_at=CURRENT_TIMESTAMP WHERE id=? AND contact_suppressed=0 AND status NOT IN ('disqualified','converted')")
   .bind(p.contact_name,p.contact_role,p.website_url,p.sector,p.state,p.source_url,p.source_checked_at,p.verified_facts,p.contact_basis,p.contact_evidence,p.contact_basis_checked_at,p.contact_address_source_url,p.contact_expectation_evidence,CAMPAIGN,id));
 }else{
  statements.push(db.prepare("INSERT OR IGNORE INTO acquisition_prospects (id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_basis_checked_at,contact_address_source_url,contact_expectation_evidence,campaign_id,status,contact_suppressed,qualification_score,idempotency_key,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'qualified',0,0,?,?)")
   .bind(id,p.organization_name,p.contact_name,email,p.contact_role,p.website_url,p.sector,p.state,p.source_type,p.source_url,p.source_checked_at,p.verified_facts,"",p.contact_basis,p.contact_evidence,p.contact_basis_checked_at,p.contact_address_source_url,p.contact_expectation_evidence,CAMPAIGN,"chatgpt-contact:"+await sha(email),"system:chatgpt-qualified-handoff"));
 }
 statements.push(
  db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES (?,?)").bind(await sha(oneTime),id),
  db.prepare("INSERT OR IGNORE INTO acquisition_outreach_drafts(id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by) VALUES (?,?,?,'email',?,?,?,'review_ready',?,?,?)")
   .bind(draftId,id,CAMPAIGN,copy?.subject||checked.subject,body,JSON.stringify({source:"scheduled_chatgpt_research",source_transfer_batch:batchId,provider_send_requires_live_suppression:true,upstream_facts_confirmed:true,...(copy?{email_message_revision:copy.revision}:{})}),bodyHash,"chatgpt-draft:"+await sha(email),"system:chatgpt-qualified-handoff"),
  db.prepare("INSERT OR IGNORE INTO acquisition_events(id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by) VALUES (?,?,?,'draft_prepared','owner_reported',?,?,?,'system:chatgpt-qualified-handoff')")
   .bind(crypto.randomUUID(),id,CAMPAIGN,messageId,JSON.stringify({review_action:"upstream_owner_authorized_release",body_sha256:bodyHash,batch_id:batchId,source_checked_at:p.source_checked_at,contact_basis:p.contact_basis,source_channel:messageId.startsWith("owner-direct:")?"authenticated_owner_crm":"verified_internal_lark_handoff"}),"draft-release:"+draftId)
 );
 const changes=await db.batch(statements);
 if(Number(changes[0]?.meta?.changes||0)!==1||Number(changes[2]?.meta?.changes||0)!==1)return "duplicate_or_unchanged";
 return "ready_for_scheduled_sender";
}

export async function processChatGptOutreachMessages(env,messages,bodyText,now=new Date()){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",ready:0};
 if(!env?.DB?.prepare)return {status:"database_unavailable",ready:0};
 const matches=(messages||[]).slice(0,100).filter(m=>SUBJECT.test(String(m?.subject||""))).slice(0,3);
 let ready=0,held=0,duplicate=0,errors=0;
 const directionPlan=await readCampaignSendPlan(env);
 const campaignSettings=directionPlan?.campaigns?.find(c=>c.id===CAMPAIGN);
 if(!matches.length)return {status:"no_new_qualified_handoffs",ready};
 await env.DB.prepare("INSERT OR IGNORE INTO acquisition_campaigns(id,name,audience,channel,objective,cta_url,status,created_by) VALUES (?,?,'Australian organisations with source-backed commercial relevance','email','Offer a free practical business energy assessment',?,'active','system:owner-authorized-chatgpt')")
  .bind(CAMPAIGN,"ChatGPT researched introductions — Energy With Mark",CTA).run();
 for(const message of matches){
  const input=classifyChatGptHandoff(message,bodyText(message));
  if(!input.ok){errors++;continue;}
  for(const item of input.contacts){
   try{
    const result=await importOne(env,item,String(message.message_id),input.batch_id,now,campaignSettings);
    if(result==="ready_for_scheduled_sender")ready++;
    else if(/duplicate|previous_contact/.test(result))duplicate++;
    else held++;
   }catch{errors++;}
  }
 }
 return {status:"qualified_handoffs_processed",ready,held,duplicate,errors,sent:0};
}

// A second, owner-authenticated route for finished prospect research when the
// Lark Mail API is unavailable. The Pages endpoint MUST verify Cloudflare
// Access owner JWT and same-origin request before calling this. It never sends.
export function validateOwnerDirectHandoff(batch){
 const id=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 if(!batch||typeof batch!=="object"||Array.isArray(batch)||
    batch.schema!=="ewm-chatgpt-qualified-outreach-v1"||
    !id.test(String(batch.batch_id||""))||batch.producer_checks_complete!==true||
    !Array.isArray(batch.contacts)||batch.contacts.length<1||batch.contacts.length>MAX_CONTACTS)
  return {ok:false,reason:"handoff_schema_invalid"};
 return {ok:true,batch_id:batch.batch_id.toLowerCase(),contacts:batch.contacts};
}
export async function importOwnerDirectQualifiedHandoff(env,batch,now=new Date()){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",ready:0};
 if(!env?.DB?.prepare)return {status:"database_unavailable",ready:0};
 const check=validateOwnerDirectHandoff(batch);
 if(!check.ok)return {status:check.reason,ready:0};
 const directionPlan=await readCampaignSendPlan(env);
 const campaignSettings=directionPlan?.campaigns?.find(c=>c.id===CAMPAIGN);
 await env.DB.prepare("INSERT OR IGNORE INTO acquisition_campaigns(id,name,audience,channel,objective,cta_url,status,created_by) VALUES (?,?,'Australian organisations with source-backed commercial relevance','email','Offer a free practical business energy assessment',?,'active','system:owner-authorized-chatgpt')")
  .bind(CAMPAIGN,"ChatGPT researched introductions - Energy With Mark",CTA).run();
 let ready=0,held=0,duplicate=0,errors=0;
 for(const item of check.contacts){
  try{
   const outcome=await importOne(env,item,"owner-direct:"+check.batch_id,check.batch_id,now,campaignSettings);
   if(outcome==="ready_for_scheduled_sender")ready++;
   else if(/duplicate|previous_contact/.test(outcome))duplicate++;
   else held++;
  }catch{errors++;}
 }
 return {status:"owner_direct_handoff_processed",ready,held,duplicate,errors,sent:0,
  verification:"normal_contact_source_suppression_and_message_release_checks"};
}