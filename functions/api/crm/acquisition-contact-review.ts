import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {validateContactResearch} from "../../contact-research-review-policy.mjs";
import {refreshExistingContactSource} from "../../existing-contact-source-relink.mjs";
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type Prospect={id:string;organization_name:string;contact_email:string|null;contact_basis:string|null;contact_suppressed:number|null;campaign_id:string|null;status:string|null;idempotency_key:string|null};
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname))return respond({error:"Owner access required."},401);
 const owner=await requireOwner(request,env);
 if(!owner)return respond({error:"Owner access required."},401);
 if(request.headers.get("origin")!==url.origin)return respond({error:"Only the signed-in owner workspace may update business research."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return respond({error:"A JSON review is required."},415);
 if(Number(request.headers.get("content-length")||0)>5500)return respond({error:"The review is too large."},413);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>5500)return respond({error:"The review is too large."},413);
  let body:unknown;
  try{body=JSON.parse(raw);}catch{return respond({error:"Invalid review JSON."},400);}
  if((body as any)?.action==="refresh_existing_contact_source"){
   const result=await refreshExistingContactSource(env,body);
   return respond(result,result.ok?200:result.status||503);
  }
  const check=validateContactResearch(body);
  if(!check.ok)return respond({error:check.error},400);
  const v=check.value!;
  const prior=await env.DB.prepare("SELECT id,organization_name,contact_email,contact_basis,contact_suppressed,campaign_id,status,idempotency_key FROM acquisition_prospects WHERE id=? LIMIT 1")
   .bind(v.id).first<Prospect>();
  if(!prior)return respond({error:"The original researched business was not found."},404);
  if(prior.idempotency_key?.startsWith("crm-reengagement:")||prior.campaign_id||
     Number(prior.contact_suppressed)===1||!["needs_permission","researched"].includes(prior.status||"")||prior.contact_basis!=="none")
   return respond({error:"This business has restrictions, another contact basis, or an outreach workflow. It cannot be modified through research enrichment."},409);
  if(prior.contact_email){
   return respond({error:"This business already has a recorded address. Review its current permission and suppression evidence in the original record; do not overwrite it."},409);
  }
  const conflicting=await env.DB.prepare("SELECT id FROM acquisition_prospects WHERE lower(contact_email)=? AND id<>? LIMIT 1").bind(v.email,v.id).first<{id:string}>();
  if(conflicting)return respond({error:"This address is already linked to another researched organisation. Review the exact legal identity; no duplicate was created."},409);
  const pending=await env.DB.prepare("SELECT id FROM acquisition_outreach_drafts WHERE prospect_id=? LIMIT 1").bind(v.id).first<{id:string}>();
  if(pending)return respond({error:"Outreach already exists for this business. Research cannot change a recipient while a draft exists."},409);
  const detail=("RESEARCH ONLY — NOT CONSENT. Public role/address evidence checked "+v.checked+
   ". "+v.evidence).slice(0,500);
  const saved=await env.DB.prepare(
   "UPDATE acquisition_prospects SET contact_email=?,contact_role=?,contact_address_source_url=?,contact_evidence=?,contact_basis='none',contact_basis_checked_at=NULL,contact_expectation_evidence=NULL,status='needs_permission',updated_at=CURRENT_TIMESTAMP WHERE id=? AND (contact_email IS NULL OR trim(contact_email)='') AND contact_basis='none' AND campaign_id IS NULL AND contact_suppressed=0 AND status IN ('needs_permission','researched') AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_drafts d WHERE d.prospect_id=acquisition_prospects.id)"
  ).bind(v.email,v.role,v.source,detail,v.id).run();
  if(!saved.success||Number(saved.meta?.changes)!==1)return respond({error:"The original record changed during review; no contact permission was added. Refresh before retrying."},409);
  const keyInput=[v.id,v.email,v.source,v.checked].join("|");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(keyInput))),x=>x.toString(16).padStart(2,"0")).join("");
  try{
   await env.DB.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,event_type,source_reference,details_json,idempotency_key,created_by) VALUES (?,?,'research_logged',?,? ,?,?)")
    .bind(crypto.randomUUID(),v.id,v.source,JSON.stringify({kind:"public_contact_research_only",marketing_consent:false,source_checked_on:v.checked}),"research-contact:"+hash,owner.email).run();
  }catch(error){
   console.error("Source contact review saved but audit insertion failed",error instanceof Error?error.name:"unknown");
   return respond({error:"The contact research was saved, but its audit readback failed. Check the original record before any further update. No outreach was authorised.",saved_research_only:true},503);
  }
  return respond({ok:true,prospect_id:v.id,status:"needs_permission",marketing_permission:"not_established",email_sent:false,campaign_created:false,customer_contacted:false,
   next_action:"Review the exact lawful basis, suppression and opt-out requirements separately before preparing any outreach."});
 }catch(error){
  console.error("Contact research review failed",error instanceof Error?error.name:"unknown");
  return respond({error:"Could not verify the contact research update. No messaging operation was attempted."},503);
 }
};