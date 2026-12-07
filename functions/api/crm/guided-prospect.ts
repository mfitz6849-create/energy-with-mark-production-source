// Owner-only single-prospect source. Read-only; does not release or send outreach.
// The existing acquisition-workspace POST remains the only approval authority.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"private,no-store","x-content-type-options":"nosniff"}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const u=new URL(request.url);
 if(!isOwnerApplicationHost(u.hostname)||!(await requireOwner(request,env)))return json({error:"Owner access required."},401);
 const id=u.searchParams.get("prospect_id")||"";
 if(!UUID.test(id))return json({error:"Choose one valid saved prospect."},400);
 try{
  const p=await env.DB.prepare(
   "SELECT id,organization_name,contact_email,contact_role,contact_basis,contact_evidence,contact_address_source_url,contact_expectation_evidence,contact_basis_checked_at,contact_suppressed,campaign_id,status FROM acquisition_prospects WHERE id=? LIMIT 1"
  ).bind(id).first<any>();
  if(!p)return json({error:"The exact saved prospect was not found."},404);
  const drafts=await env.DB.prepare(
   "SELECT d.id,d.prospect_id,d.campaign_id,d.status,d.subject,d.body,d.body_sha256,d.eligibility_snapshot_json,d.follow_up_number,c.status AS campaign_status,c.channel AS campaign_channel FROM acquisition_outreach_drafts d JOIN acquisition_campaigns c ON c.id=d.campaign_id WHERE d.prospect_id=? ORDER BY d.created_at DESC LIMIT 15"
  ).bind(id).all<any>();
  const suppress=await env.DB.prepare(
   "SELECT 1 AS held FROM people WHERE lower(email)=lower(?) AND do_not_contact=1 LIMIT 1"
  ).bind(String(p.contact_email||"")).first<any>();
  const events=await env.DB.prepare(
   "SELECT event_type FROM acquisition_events WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','bounce','provider_blocked') LIMIT 1"
  ).bind(id).first<any>();
  const deliveries=await env.DB.prepare(
   "SELECT d.draft_id,d.status,d.sent_at FROM acquisition_outreach_deliveries d JOIN acquisition_outreach_drafts a ON a.id=d.draft_id WHERE a.prospect_id=? ORDER BY d.created_at DESC LIMIT 15"
  ).bind(id).all<any>();
  const held=new Set((deliveries.results||[]).map((d:any)=>String(d.draft_id)));
  const result=(drafts.results||[]).map((d:any)=>{
   let snapshot:any={};
   try{snapshot=JSON.parse(String(d.eligibility_snapshot_json||"{}"));}catch{}
   const canReview=d.status==="held"&&d.follow_up_number===0&&snapshot.owner_approval_pending===true&&
    !held.has(String(d.id))&&p.contact_suppressed===0&&!suppress&&!events&&
    d.campaign_status==="active"&&d.campaign_channel==="email"&&d.campaign_id===p.campaign_id&&
    String(p.contact_basis||"")!=="none"&&!!p.contact_email;
   return {id:d.id,prospect_id:d.prospect_id,campaign_id:d.campaign_id,status:d.status,
    subject:d.subject,body:d.body,body_sha256:d.body_sha256,follow_up_number:d.follow_up_number,
    approval_pending:snapshot.owner_approval_pending===true,
    eligible_for_owner_review:canReview,delivery_attempted:held.has(String(d.id)),
    campaign_status:d.campaign_status};
  });
  return json({ok:true,prospect:p,drafts:result,do_not_contact:!!suppress,
   suppressed_by_event:!!events,contact_send_authorized:false,
   warning:"Reviewing a draft does not establish lawful consent or delivery. The original gated approval endpoint rechecks eligibility and may permit an enabled Worker to send."});
 }catch(error){
  console.error("Guided prospect lookup failed",error instanceof Error?error.name:"unknown");
  return json({error:"The current research or outreach evidence could not be verified. Nothing changed."},503);
 }
};
