import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {evaluateOutreachEligibility} from "../../acquisition-policy.mjs";
import {withApprovedEmailSignature} from "../../owner-signature.mjs";
import {approvedCampaignScope} from "../../campaign-autopilot-policy.mjs";
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const fail=(message:string,status=409)=>json({ok:false,error:message,marketing_sent:false},status);
const sha=/^[a-f0-9]{64}$/i,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))return fail("Owner access required",401);
 try{
  const rows=await env.DB.prepare("SELECT a.campaign_id,c.name,a.sector,a.status,a.approved_at,a.expires_at,a.max_new_drafts,a.max_daily_drafts, (SELECT COUNT(*) FROM acquisition_outreach_drafts d WHERE d.campaign_id=a.campaign_id AND d.created_by='system:campaign-autopilot') AS prepared_auto, (SELECT COUNT(*) FROM acquisition_outreach_deliveries x WHERE x.campaign_id=a.campaign_id AND x.status='sent') AS confirmed_sent, (SELECT COUNT(*) FROM acquisition_events e WHERE e.campaign_id=a.campaign_id AND e.event_type='reply_received') AS replies, (SELECT COUNT(*) FROM acquisition_events e WHERE e.campaign_id=a.campaign_id AND e.event_type='unsubscribed') AS unsubscribes FROM ewm_campaign_autopilot a JOIN acquisition_campaigns c ON c.id=a.campaign_id ORDER BY a.approved_at DESC LIMIT 20").all();
  return json({ok:true,policies:rows.results||[],no_send_claim:true});
 }catch{return fail("Campaign-level automation is not yet initialised in the production database.",503);}
};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const owner=isOwnerApplicationHost(new URL(request.url).hostname)?await requireOwner(request,env):null;
 if(!owner)return fail("Owner access required",401);
 if(request.headers.get("origin")!==new URL(request.url).origin||!request.headers.get("content-type")?.includes("application/json"))return fail("Use the signed-in owner screen.",403);
 if(Number(request.headers.get("content-length")||0)>2200)return fail("Campaign request too large",413);
 let data:any;try{data=await request.json();}catch{return fail("Invalid request",400);}
 if(data?.action==="pause_campaign"){
  if(!uuid.test(String(data.campaign_id||""))||data.confirm_pause!==true||
     Object.keys(data).some(k=>!["action","campaign_id","confirm_pause"].includes(k)))
   return fail("Select a saved campaign to pause.",400);
  try{
   const result=await env.DB.batch([
    env.DB.prepare("UPDATE ewm_campaign_autopilot SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND status='active'").bind(data.campaign_id),
    env.DB.prepare("UPDATE acquisition_campaigns SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active' AND channel='email'").bind(data.campaign_id)
   ]);
   if(Number(result[0]?.meta?.changes||0)!==1)return fail("The campaign was not active or has already been paused.");
   return json({ok:true,campaign_id:data.campaign_id,status:"paused",sending_stopped_for_new_attempts:true});
  }catch{return fail("The campaign pause could not be confirmed.",503);}
 }
 if(!data||data.action!=="approve_campaign"||data.confirm_autonomous_future_drafts!==true||
  Object.keys(data).some(k=>!["action","campaign_id","samples","confirm_autonomous_future_drafts"].includes(k))||
  !uuid.test(String(data.campaign_id||""))||!Array.isArray(data.samples)||data.samples.length<1||data.samples.length>10)
  return fail("Approve at least one complete first message to authorise this industry campaign.",400);
 const seen=new Set<string>();
 for(const s of data.samples){
  if(!s||!uuid.test(String(s.id||""))||!sha.test(String(s.body_sha256||""))||seen.has(s.id)||Object.keys(s).some(k=>!["id","body_sha256"].includes(k)))
   return fail("The exact sample draft IDs and hashes are required.",400);
  seen.add(s.id);
 }
 try{
  if(await env.DB.prepare("SELECT 1 FROM ewm_campaign_autopilot WHERE campaign_id=?").bind(data.campaign_id).first())
   return fail("This campaign already has an authorisation. It cannot silently be extended.");
  const campaign=await env.DB.prepare("SELECT * FROM acquisition_campaigns WHERE id=? AND status='active' AND channel='email'").bind(data.campaign_id).first<any>();
  if(!campaign)return fail("The campaign is not an active email campaign.");
  const mail=await env.DB.prepare("SELECT status,granted_scopes FROM lark_mail_connection WHERE id=1").first<any>();
  if(!env.LARK_APP_SECRET||mail?.status!=="connected"||!String(mail.granted_scopes||"").split(/\s+/).includes("mail:user_mailbox.message:send"))
   return fail("The existing Lark Communications permission is not recorded for this campaign.");
  const selected=[];
  for(const sample of data.samples){
   const row=await env.DB.prepare("SELECT d.*,p.contact_email,p.sector,p.source_type,p.contact_basis,p.contact_evidence,p.contact_role,p.contact_address_source_url,p.contact_expectation_evidence,p.source_url,p.source_checked_at,p.contact_suppressed,p.status AS prospect_status,p.campaign_id AS prospect_campaign_id,c.objective AS campaign_objective,c.cta_url AS campaign_cta,c.status AS campaign_status FROM acquisition_outreach_drafts d JOIN acquisition_prospects p ON p.id=d.prospect_id JOIN acquisition_campaigns c ON c.id=d.campaign_id WHERE d.id=? AND d.campaign_id=?").bind(sample.id,data.campaign_id).first<any>();
   if(!row||row.body_sha256!==sample.body_sha256||row.prospect_campaign_id!==campaign.id||
    row.prospect_status==="disqualified"||row.contact_suppressed||!evaluateOutreachEligibility(row,campaign).eligible||
    withApprovedEmailSignature(row.body)!==row.body)return fail("One sample has changed or is ineligible. Nothing was authorised.");
   const [prior,person,sent,excluded]=await Promise.all([
    env.DB.prepare("SELECT 1 FROM acquisition_outreach_deliveries WHERE prospect_id=? LIMIT 1").bind(row.prospect_id).first(),
    env.DB.prepare("SELECT 1 FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1").bind(row.contact_email).first(),
    env.DB.prepare("SELECT 1 FROM lark_mail_messages WHERE lower(from_email)=lower(?) OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) j WHERE lower(json_extract(j.value,'$.mail_address'))=lower(?))) LIMIT 1").bind(row.contact_email,row.contact_email).first(),
    env.DB.prepare("SELECT 1 FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce','provider_blocked','message_sent') LIMIT 1").bind(row.prospect_id).first()
   ]);
   if(prior||person||sent||excluded)return fail("Existing outreach, reply or suppression requires this sample to remain held.");
   // An individually approved first email may be reused only with an exact
   // matching owner-approval receipt. This never authorises the campaign by itself.
   const previouslyApproved=row.status==="review_ready"?
    Boolean(await env.DB.prepare(`SELECT 1 FROM acquisition_events e
      WHERE e.idempotency_key=? AND e.campaign_id=? AND e.prospect_id=?
       AND e.event_type='draft_prepared'
       AND json_valid(e.details_json)=1
       AND json_extract(e.details_json,'$.review_action')='explicit_owner_draft_release'
       AND lower(json_extract(e.details_json,'$.body_sha256'))=lower(?)
       LIMIT 1`)
     .bind("draft-release:"+row.id,campaign.id,row.prospect_id,row.body_sha256).first()):false;
   if(row.status!=="held"&&!previouslyApproved)
    return fail("This email lacks a matching held or previously approved first-contact decision.");
   selected.push({...row,id:sample.id,channel:row.channel,status:row.status,
    previous_explicit_owner_approval:previouslyApproved,
    follow_up_number:Number(row.follow_up_number||0),campaign_id:row.campaign_id});
  }
  const policy=approvedCampaignScope(selected);
  if(!policy.ok)return fail(policy.reason||"Sample is outside a single approved audience.");
  const steps:any[]=[];
  const newReleaseIndices:number[]=[];
  for(const s of selected){
   if(s.previous_explicit_owner_approval)continue; // Do not overwrite its existing approval.
   const firstIndex=steps.length;
   steps.push(env.DB.prepare("UPDATE acquisition_outreach_drafts SET status='review_ready' WHERE id=? AND status='held' AND body_sha256=? AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=acquisition_outreach_drafts.id)").bind(s.id,s.body_sha256));
   steps.push(env.DB.prepare("INSERT OR IGNORE INTO acquisition_events(id,prospect_id,campaign_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by) SELECT ?,prospect_id,campaign_id,'draft_prepared','owner_reported',?,?,?,? FROM acquisition_outreach_drafts WHERE id=? AND status='review_ready' AND body_sha256=?")
    .bind(crypto.randomUUID(),s.id,JSON.stringify({review_action:"explicit_owner_draft_release",body_sha256:s.body_sha256,owner_acknowledged_worker_may_send:true,policy_scope:"one_sector_one_offer_30_days"}),"draft-release:"+s.id,owner.email,s.id,s.body_sha256));
   newReleaseIndices.push(firstIndex);
  }
  // A campaign-level authority is written LAST, only if every reviewed sample
  // has been released and carries its own matching exact owner approval.
  // A partial D1 batch therefore cannot create an unattended campaign.
  const samplesJson=JSON.stringify(data.samples);
  steps.push(env.DB.prepare(`INSERT OR IGNORE INTO ewm_campaign_autopilot(campaign_id,sector,status,objective,cta_url,template_version,approved_sample_json,approved_by,approved_at,expires_at,max_new_drafts,max_daily_drafts)
    SELECT ?,?,'active',?,?,?,?,?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM json_each(?) j JOIN acquisition_outreach_drafts d
      ON d.id=json_extract(j.value,'$.id') AND lower(d.body_sha256)=lower(json_extract(j.value,'$.body_sha256'))
      WHERE d.campaign_id=? AND d.status='review_ready')=?
    AND (SELECT COUNT(*) FROM json_each(?) j JOIN acquisition_events e
      ON e.idempotency_key='draft-release:'||json_extract(j.value,'$.id')
      WHERE e.campaign_id=? AND e.event_type='draft_prepared' AND json_valid(e.details_json)=1
        AND json_extract(e.details_json,'$.review_action')='explicit_owner_draft_release'
        AND lower(json_extract(e.details_json,'$.body_sha256'))=lower(json_extract(j.value,'$.body_sha256')))=?
    AND NOT EXISTS(SELECT 1 FROM json_each(?) j JOIN acquisition_outreach_deliveries x
      ON x.draft_id=json_extract(j.value,'$.id'))`)
    .bind(campaign.id,policy.sector,policy.objective,policy.cta_url,policy.template_version,
     samplesJson,owner.email,policy.approved_at,policy.expires_at,policy.max_new_drafts,policy.max_daily_drafts,
     samplesJson,campaign.id,selected.length,samplesJson,campaign.id,selected.length,samplesJson));
  const result=await env.DB.batch(steps);
  if(result.some((r:any)=>r.success===false)||Number(result[result.length-1]?.meta?.changes)!==1||
    newReleaseIndices.some(i=>Number(result[i]?.meta?.changes)!==1||Number(result[i+1]?.meta?.changes)!==1))
   return fail("The campaign authorisation was not confirmed. Do not assume sending.");
  return json({ok:true,campaign_id:campaign.id,approved_samples:selected.length,sector:policy.sector,expires_at:policy.expires_at,
   daily_auto_draft_cap:policy.max_daily_drafts,total_auto_draft_cap:null,prepared_drafts_have_no_cumulative_cap:true,
   reused_previous_approvals:selected.length-newReleaseIndices.length,
   release_recorded:true,marketing_sent:false,ready_for_scheduled_worker:true});
 }catch(error){console.error("campaign_autopilot_authorisation_failed",error instanceof Error?error.name:"unknown");
  return fail("Campaign approval could not be verified against current production records.",503);}
};
