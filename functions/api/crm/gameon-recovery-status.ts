// Read-only owner diagnosis of original Game On contact handoffs.
// Never alters research, campaigns, approvals, draft status, or mail.
import {requireOwner,isOwnerApplicationHost,type Env} from "../../_auth";
import {normalizeEmail} from "../../acquisition-policy.mjs";
import {GAME_ON_CAMPAIGN_ID} from "../../campaign-directions.mjs";
const respond=(v:unknown,status=200)=>Response.json(v,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"
}});
// ownerAlreadyVerified may only be true after the calling owner-only Pages route
// has checked the Access JWT and same origin. Direct calls always verify.
export async function handleGameOnRecoveryReadback(request:Request,env:Env,alreadyParsed?:unknown,ownerAlreadyVerified=false){
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname)||(!ownerAlreadyVerified&&!(await requireOwner(request,env))))
  return respond({error:"Owner access required."},401);
 if(request.headers.get("origin")!==url.origin)
  return respond({error:"Use the authenticated owner CRM."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return respond({error:"JSON required."},415);
 if(Number(request.headers.get("content-length")||0)>2400)
  return respond({error:"Too many addresses."},413);
 if(!env.DB?.prepare)return respond({error:"Database unavailable."},503);
 try{
  const raw=alreadyParsed===undefined?await request.text():JSON.stringify(alreadyParsed);
  if(new TextEncoder().encode(raw).length>2400)return respond({error:"Too many addresses."},413);
  const body=alreadyParsed===undefined?JSON.parse(raw):alreadyParsed;
  if(!body||body.action!=="readback"||body.campaign_id!==GAME_ON_CAMPAIGN_ID||
    !Array.isArray(body.emails)||body.emails.length<1||body.emails.length>8)
   return respond({error:"Specify 1–8 Game On contact addresses."},400);
  const emails=body.emails.map((v:unknown)=>normalizeEmail(v));
  if(emails.some((v:string|null)=>!v)||new Set(emails).size!==emails.length)
   return respond({error:"Addresses must be distinct, valid business email addresses."},400);
  const rows=[];
  for(const email of emails as string[]){
   const prospects=await env.DB.prepare(`SELECT id,organization_name,campaign_id,status,
      contact_suppressed,created_by,source_checked_at
     FROM acquisition_prospects WHERE lower(contact_email)=? ORDER BY created_at DESC LIMIT 6`)
    .bind(email).all();
   const history=await env.DB.prepare(`SELECT
     (SELECT COUNT(*) FROM people WHERE lower(email)=? AND do_not_contact=1) AS dnc,
     (SELECT COUNT(*) FROM lark_mail_messages WHERE lower(from_email)=?
      OR (folder_id='SENT' AND EXISTS(SELECT 1 FROM json_each(to_json) j
       WHERE lower(json_extract(j.value,'$.mail_address'))=?))) AS mail_history,
     (SELECT COUNT(*) FROM acquisition_outreach_deliveries v JOIN acquisition_prospects p
      ON p.id=v.prospect_id WHERE lower(p.contact_email)=?
      AND v.status IN ('sent','sending','uncertain')) AS delivery_history`)
    .bind(email,email,email,email).first();
   const found=[];
   for(const prospect of (prospects.results||[]) as Array<{id:string;organization_name:string;campaign_id:string|null;status:string;contact_suppressed:number;created_by:string;source_checked_at:string}>){
    const drafts=await env.DB.prepare(`SELECT d.id,d.campaign_id,d.status,d.created_by,
       d.body_sha256,d.eligibility_snapshot_json,release.details_json AS release_details,
       x.status AS delivery_status
      FROM acquisition_outreach_drafts d
      LEFT JOIN acquisition_events release ON release.idempotency_key='draft-release:'||d.id
      LEFT JOIN acquisition_outreach_deliveries x ON x.draft_id=d.id
      WHERE d.prospect_id=? ORDER BY d.created_at DESC LIMIT 10`).bind(prospect.id).all();
    const suppression=await env.DB.prepare(`SELECT COUNT(*) AS n FROM acquisition_events
      WHERE prospect_id=? AND event_type IN ('unsubscribed','declined','reply_received','bounce',
       'provider_blocked','message_sent','consultation_booked')`).bind(prospect.id).first<{n:number}>();
    found.push({id:prospect.id,organization_name:prospect.organization_name,
     campaign_id:prospect.campaign_id,status:prospect.status,
     contact_suppressed:Number(prospect.contact_suppressed||0),created_by:prospect.created_by,
     source_checked_at:prospect.source_checked_at,
     suppression_events:Number(suppression?.n||0),
     drafts:(drafts.results||[]).map((d:any)=>{
      let snap:any={},release:any={};
      try{snap=JSON.parse(d.eligibility_snapshot_json||"{}")}catch{}
      try{release=JSON.parse(d.release_details||"{}")}catch{}
      return {id:d.id,campaign_id:d.campaign_id,status:d.status,created_by:d.created_by,
       delivery_status:d.delivery_status,release_action:release.review_action||null,
       release_hash_matches:String(release.body_sha256||"").toLowerCase()===
        String(d.body_sha256||"").toLowerCase(),
       approved_policy:snap.approved_campaign_policy||null,
       message_revision:snap.email_message_revision??null};
     })});
   }
   rows.push({email,do_not_contact:Number((history as any)?.dnc||0)>0,
    mail_history:Number((history as any)?.mail_history||0),
    prior_send_attempts:Number((history as any)?.delivery_history||0),
    prospects:found});
  }
  return respond({ok:true,read_only:true,campaign_id:GAME_ON_CAMPAIGN_ID,results:rows,external_emails_sent:0});
 }catch(e){
  console.error("gameon_owner_readback_failed",e instanceof Error?e.name:"unknown");
  return respond({error:"Game On readback unavailable. No records changed."},503);
 }
}
export const onRequestPost:PagesFunction<Env>=async({request,env})=>handleGameOnRecoveryReadback(request,env);
