// Reusable source-backed finished EMAIL PREVIEWS from the existing hourly ChatGPT task.
// This does not change V1 contact-ready rules, does not authorise contact and never sends mail.
// Existing validateCompletedOutreach is reused verbatim; campaign sample emails are held
// until the owner approves their exact body hashes via the existing autopilot authority.
import {validateCompletedOutreach} from "./chatgpt-qualified-handoff.js";
import {reviewRecipientWhy} from "../../../functions/acquisition-why-policy.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {renderCampaignMessage} from "../../../functions/campaign-message.mjs";
import {GAME_ON_CAMPAIGN_ID,effectiveCycle,localDay,checkPlan} from "../../../functions/campaign-directions.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUBJECT=/^EWM CAMPAIGN OUTREACH PREVIEW V2 ([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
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
export function parseCampaignOutreachPreview(message,body){
 const match=SUBJECT.exec(String(message?.subject||""));
 if(!match)return {ok:false,ignore:true,reason:"not_gameon_preview"};
 if(String(message?.head_from?.mail_address||"").trim().toLowerCase()!==FROM||
  !Array.isArray(message?.to)||!message.to.some(x=>String(x?.mail_address||"").trim().toLowerCase()===TO))
  return {ok:false,reason:"incorrect_internal_sender_or_recipient"};
 const raw=String(body||"");
 if(!raw||new TextEncoder().encode(raw).length>24000)return {ok:false,reason:"invalid_packet_size"};
 let p;try{p=JSON.parse(raw)}catch{return {ok:false,reason:"invalid_packet_json"};}
 if(p?.schema!=="ewm-campaign-qualified-preview-v2"||!UUID.test(p.batch_id||"")||
  p.batch_id.toLowerCase()!==match[1].toLowerCase()||
  !UUID.test(p.campaign_id||"")||p.producer_checks_complete!==true||
  !Number.isInteger(p.instruction_revision)||!Array.isArray(p.contacts)||
  p.contacts.length<1||p.contacts.length>8)return {ok:false,reason:"invalid_campaign_contract"};
 if(p.campaign_id===GAME_ON_CAMPAIGN_ID)
  return {ok:false,reason:"gameon_requires_dedicated_v2"};
 return {ok:true,packet:p,batch_id:match[1].toLowerCase()};
}
function findVerifiedWhy(item,p,now){
 if(typeof item?.why_fact!=="string"||!item.why_fact.trim())return null;
 const source=item.why_source_url||p.source_url;
 const tested=reviewRecipientWhy({
  prospect_id:"00000000-0000-4000-8000-000000000001",
  fact:item.why_fact,source_url:source,
  source_checked_on:String(item.why_checked_on||""),
  checked_exact_source:true,confirmed_fact_not_guess:true,confirm_research_only:true
 },now);
 if(!tested.ok||![p.source_url,p.contact_address_source_url].includes(tested.value.source_url))return null;
 return tested.value;
}
async function one(env,item,messageId,batchId,now,policy,campaign,details){
 // Frozen existing V1 validator is the authoritative CONTACT-READY check.
 const checked=validateCompletedOutreach(item,now);
 if(!checked.ok)return {status:"held",reason:checked.reason};
 const p=checked.prospect;
 // Campaign audience is one sector ("club"), but this is NOT another
 // prospect evidence prerequisite: it only prevents cross-campaign misrouting.
 if(campaign.id===GAME_ON_CAMPAIGN_ID&&p.sector!=="club")return {status:"held",reason:"outside_gameon_club_audience"};
 const email=p.contact_email,db=env.DB;
 const [existing,person,mail,prior]=await Promise.all([
  db.prepare("SELECT id FROM acquisition_prospects WHERE lower(contact_email)=? LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(email).first(),
  db.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=? OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) v WHERE lower(json_extract(v.value,'$.mail_address'))=?)) LIMIT 1").bind(email,email).first(),
  db.prepare("SELECT 1 FROM acquisition_outreach_deliveries d JOIN acquisition_prospects p ON p.id=d.prospect_id WHERE lower(p.contact_email)=? AND d.status IN ('sent','uncertain','sending') LIMIT 1").bind(email).first()
 ]);
 if(existing||person||mail||prior)return {status:"duplicate_or_suppressed"};
 const prospectId=crypto.randomUUID(),draftId=crypto.randomUUID(),why=findVerifiedWhy(item,p,now);
 // Only an existing, unexpired, exact Game On authorisation can activate
 // automatic template-based draft creation for later source-backed contacts.
 const auto=policy?.status==="active"&&Date.parse(policy.expires_at)>now.getTime()&&
  policy.campaign_id===campaign.id&&policy.sector===p.sector&&
  policy.source_restriction==="public_business_source"&&
  policy.objective===details.objective&&
  policy.cta_url===CTA;
 const autoEligible=auto&&Boolean(why);
 const sql=[];
 sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_prospects
  (id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,contact_basis_checked_at,contact_address_source_url,contact_expectation_evidence,campaign_id,status,contact_suppressed,qualification_score,idempotency_key,created_by)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'qualified',0,0,?,?)`)
  .bind(prospectId,p.organization_name,p.contact_name,email,p.contact_role,p.website_url,p.sector,p.state,
   p.source_type,p.source_url,p.source_checked_at,p.verified_facts,"",p.contact_basis,p.contact_evidence,
   p.contact_basis_checked_at,p.contact_address_source_url,p.contact_expectation_evidence,
   campaign.id,"campaign-preview-contact:"+await sha(email),"system:campaign-qualified-preview"));
 if(why){
  sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_events
   (id,prospect_id,campaign_id,event_type,source_reference,details_json,idempotency_key,created_by)
   VALUES (?,?,?,'research_logged',?,?,?,'system:campaign-qualified-preview')`)
   .bind(crypto.randomUUID(),prospectId,campaign.id,why.source_url,
    JSON.stringify({kind:"checked_outreach_reason_v1",research_only:true,marketing_permission_granted:false,
     owner_checked:false,automation_source_verified:true,source_verification_method:"official_webpage",
     fact:why.fact,source_url:why.source_url,source_checked_on:why.source_checked_on}),
    "campaign-preview-source-why:"+await sha(email)));
 }
 if(!autoEligible){
  const unsubToken=token(),link=CTA+"api/acquisition-unsubscribe?token="+unsubToken;
  const copy=renderCampaignMessage(campaign,p,why?.fact||p.verified_facts,link);
  const body=withApprovedEmailSignature(copy?.body||checked.body+
   "\n\nIf you'd rather not receive another email from me, unsubscribe: "+link);
  if(!body||body.length>8000)return {status:"held",reason:"finished_email_too_long"};
  const digest=await sha(body);
  sql.push(db.prepare("INSERT OR IGNORE INTO acquisition_unsubscribe_tokens(token_sha256,prospect_id) VALUES (?,?)")
   .bind(await sha(unsubToken),prospectId));
  sql.push(db.prepare(`INSERT OR IGNORE INTO acquisition_outreach_drafts
   (id,prospect_id,campaign_id,channel,subject,body,eligibility_snapshot_json,status,body_sha256,idempotency_key,created_by)
   VALUES (?,?,?,'email',?,?,?,'held',?,?,?)`)
   .bind(draftId,prospectId,campaign.id,copy?.subject||checked.subject,body,
    JSON.stringify({owner_approval_pending:true,campaign:campaign.name,source_transfer_batch:batchId,
     evidence_requirements:"same_as_existing_v1",no_send_authority:true,source_message_id:messageId,
     ...(copy?{email_message_revision:copy.revision}:{} )}),
    digest,"campaign-preview:"+await sha(email),"system:campaign-qualified-preview"));
 }
 const results=await db.batch(sql);
 if(results.some(x=>x?.success===false)||Number(results[0]?.meta?.changes||0)!==1)
  return {status:"duplicate_or_conflict"};
 // Unlike the existing V1, no owner release event is inserted. Thus not sendable.
 return {status:autoEligible?"qualified_for_existing_policy_template":"sample_held_for_owner",has_verified_why:!!why};
}

// One shared intake for all new AI/manual campaigns. No campaign inherits
// the generic V1 qualified send authority from an unrelated campaign.
export async function processCampaignOutreachPreviews(env,messages,bodyText,now=new Date()){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",prepared:0};
 if(!env.DB?.prepare||!env.EWM_MEDIA)return {status:"storage_unavailable",prepared:0};
 const matches=(messages||[]).slice(0,100).filter(m=>SUBJECT.test(String(m?.subject||""))).slice(0,3);
 if(!matches.length)return {status:"no_campaign_outreach_previews",prepared:0};
 const plan=await currentPlan(env);
 if(!plan)return {status:"campaign_directions_unavailable",prepared:0};
 const today=localDay(now);
 let prepared=0,held=0,duplicates=0,auto=0,skipped=0;
 for(const message of matches){
  const parsed=parseCampaignOutreachPreview(message,bodyText(message));
  if(!parsed.ok){held++;continue}
  const campaign=plan.campaigns.find(c=>c.id===parsed.packet.campaign_id&&!c.existing&&c.id!==GAME_ON_CAMPAIGN_ID);
  const cycle=campaign?effectiveCycle(campaign,today):null;
  if(!campaign||!["research","active"].includes(campaign.status)||!cycle||
   today<cycle.starts||today>=cycle.expires||
   parsed.packet.instruction_revision!==plan.revision){held++;continue}
  const receiptKey="owner/campaign-direction/v1/outreach-preview-receipts/"+parsed.batch_id+".json";
  if(await env.EWM_MEDIA.head(receiptKey)){skipped++;continue}
  // A D1 campaign row is only a container for HELD previews. It is NOT approval.
  const objective=campaign.id===GAME_ON_CAMPAIGN_ID?
   "Early energy review for Australian community sporting clubs":
   String(campaign.description||campaign.instructions||"Practical energy review").slice(0,500);
  const audience=String(campaign.audience||"Australian organisations").slice(0,240);
  await env.DB.prepare(`INSERT OR IGNORE INTO acquisition_campaigns
   (id,name,audience,channel,objective,cta_url,status,created_by)
   VALUES (?,?,?,'email',?,?,'active','system:campaign-research-preparation')`)
   .bind(campaign.id,String(campaign.name).slice(0,120),audience,objective,CTA).run();
  const saved=await env.DB.prepare("SELECT id,status,channel,objective,cta_url FROM acquisition_campaigns WHERE id=?")
   .bind(campaign.id).first();
  if(saved?.status!=="active"||saved?.channel!=="email"||saved.objective!==objective||saved.cta_url!==CTA){held++;continue}
  let policy=null,batchErrors=0;
  try{policy=await env.DB.prepare("SELECT * FROM ewm_campaign_autopilot WHERE campaign_id=? LIMIT 1").bind(campaign.id).first()}catch{}
  const outcomes={prepared:0,held:0,duplicates:0,auto_qualified:0};
  for(const item of parsed.packet.contacts){
   try{
    const result=await one(env,item,String(message.message_id||""),parsed.batch_id,now,policy,campaign,{objective});
    if(result.status==="sample_held_for_owner"){prepared++;outcomes.prepared++}
    else if(result.status==="qualified_for_existing_policy_template"){auto++;outcomes.auto_qualified++}
    else if(["duplicate_or_suppressed","duplicate_or_conflict"].includes(result.status)){duplicates++;outcomes.duplicates++}
    else{held++;outcomes.held++}
   }catch(error){held++;batchErrors++;console.error("Campaign sample held",error instanceof Error?error.name:"unknown");}
  }
  // Never treat partial database failure as a successful receipt.
  if(batchErrors)continue;
  await env.EWM_MEDIA.put(receiptKey,JSON.stringify({
    schema:"ewm-campaign-outreach-preview-receipt-v2",campaign_id:campaign.id,
    batch_id:parsed.batch_id,revision:plan.revision,processed_at:now.toISOString(),
    ...outcomes,external_emails_sent:0,owner_approval_granted:false,
    note:"Qualified prospects and initial complete messages remain held until explicit approval."
  }),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},
   customMetadata:{campaign_id:campaign.id,batch_id:parsed.batch_id,prepared:String(outcomes.prepared),
    status:"held_for_owner",received_at:now.toISOString()}});
 }
 return {status:"campaign_outreach_previews_processed",prepared,auto_qualified:auto,
  duplicates,held,already_processed:skipped,external_emails_sent:0};
}
