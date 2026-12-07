import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {reviewRecipientWhy} from "../../acquisition-why-policy.mjs";
const reply=(v:unknown,status=200)=>Response.json(v,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 if(!isOwnerApplicationHost(url.hostname))return reply({error:"Only the owner CRM may record checked research."},401);
 const actor=await requireOwner(request,env);
 if(!actor)return reply({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==url.origin)return reply({error:"Use the signed-in Energy With Mark workspace."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return reply({error:"The source review must use JSON."},415);
 if(Number(request.headers.get("content-length")||0)>3200)return reply({error:"Review too long."},413);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>3200)return reply({error:"Review too long."},413);
  let input:unknown;
  try{input=JSON.parse(raw);}catch{return reply({error:"Invalid source review."},400);}
  const check=reviewRecipientWhy(input);
  if(!check.ok)return reply({error:check.error},400);
  const v=check.value!;
  const p=await env.DB.prepare("SELECT id,source_type,source_url,contact_suppressed,status,source_checked_at FROM acquisition_prospects WHERE id=? LIMIT 1")
   .bind(v.id).first<{id:string;source_type:string;source_url:string;contact_suppressed:number;status:string;source_checked_at:string}>();
  if(!p)return reply({error:"Business not found in the live CRM."},404);
  if(p.source_type==="customer_reengagement"||Number(p.contact_suppressed)!==0||p.status==="disqualified")
   return reply({error:"This record needs its own customer-history or restriction review, not cold-prospect research."},409);
  if(new URL(p.source_url).toString()!==v.source_url)
   return reply({error:"Review the original source linked to this exact CRM business. A different website needs a new source-research record."},409);
  const already=await env.DB.prepare("SELECT 1 AS present FROM acquisition_outreach_drafts WHERE prospect_id=? LIMIT 1").bind(p.id).first();
  if(already)return reply({error:"A draft already exists for this business. The current message will not be silently changed; use the existing draft review process."},409);
  const info=JSON.stringify({kind:"checked_outreach_reason_v1",fact:v.fact,source_url:v.source_url,
   source_checked_on:v.source_checked_on,research_only:true,owner_checked:true,
   marketing_permission_granted:false,customer_contacted:false,independent_web_verification:false});
  const hex=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(p.id+"|"+v.fact+"|"+v.source_url+"|"+v.source_checked_on))))
   .map(b=>b.toString(16).padStart(2,"0")).join("");
  const written=await env.DB.prepare("INSERT OR IGNORE INTO acquisition_events (id,prospect_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) VALUES (?,?,'research_logged',?,?,?,?, 'owner_reported')")
   .bind(crypto.randomUUID(),p.id,v.source_url,info,"why-source:"+p.id+":"+hex,actor.email).run();
  if(!written.success)return reply({error:"The source-backed reason was not saved."},503);
  const saved=await env.DB.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=? AND idempotency_key=? AND event_type='research_logged' LIMIT 1")
   .bind(p.id,"why-source:"+p.id+":"+hex).first<{details_json:string}>();
  if(!saved||!JSON.parse(saved.details_json)?.owner_checked)return reply({error:"The saved fact could not be confirmed. No draft or email was created."},503);
  return reply({ok:true,prospect_id:p.id,checked_why:v.fact,reviewed_source:v.source_url,
   research_only:true,marketing_permission_granted:false,draft_created:false,email_sent:false,
   note:"The short fact is saved separately from original research, and may be used in a future HELD draft. It does not verify permission or send a message."});
 }catch(error){
  console.error("Checked recipient reason could not be saved",error instanceof Error?error.name:"unknown");
  return reply({error:"The source-backed reason was not confirmed. No message was sent."},503);
 }
};