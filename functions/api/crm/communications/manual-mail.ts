// Manually owner-approved operational correspondence only. Never prospecting/marketing.
import {requireOwner,type Env} from "../../../_auth";
import {getLarkAccessToken} from "../../../lark-access-token.mjs";
import {withApprovedEmailSignature} from "../../../owner-signature.mjs";
const HOSTS=new Set(["energywithmark.com.au","energy-with-mark-business.pages.dev"]);
const ROOT="https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me";
const MAILBOX="mark@energywithmark.com.au";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const emailRE=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const subjectReply=(s:string)=>/^(re|aw|sv)\s*:/i.test(s)?s:"Re: "+s;
const simpleBase64=(bytes:Uint8Array)=>{
 let out="";for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(out);
};
const urlBase64=(bytes:Uint8Array)=>simpleBase64(bytes).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const validMessageHeader=(s:unknown)=>{
 if(typeof s!=="string")return null;
 const trim=s.trim().replace(/^<|>$/g,"");
 return trim.length<990&&/^[\x21-\x3a\x3c-\x7e]+$/.test(trim)&&trim.includes("@")?"<"+trim+">":null;
};
type Input={request_id?:unknown;action?:unknown;to?:unknown;subject?:unknown;body?:unknown;
 source_message_id?:unknown;confirmed?:unknown;purpose?:unknown;relationship_confirmed?:unknown};
async function lark(url:string,token:string,options:RequestInit={}):Promise<any>{
 const r=await fetch(url,{...options,headers:{authorization:"Bearer "+token,accept:"application/json",...(options.headers||{})}});
 const b=await r.json().catch(()=>null) as any;
 if(!r.ok||b?.code!==0)throw Error("lark_"+String(b?.code??r.status).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,40));
 return b.data||{};
}
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const u=new URL(request.url);
 if(!HOSTS.has(u.hostname.toLowerCase())||request.headers.get("origin")!==u.origin||
   !(await requireOwner(request,env)))return json({ok:false,error:"Owner sign-in and same-origin access required."},403);
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
  return json({ok:false,error:"JSON body required."},415);
 if(Number(request.headers.get("content-length")||0)>13000)return json({ok:false,error:"Message is too large."},413);
 let input:Input;
 try{
  const raw=await request.text();if(raw.length>13000)throw Error("too_large");
  input=JSON.parse(raw);
  if(!input||typeof input!=="object"||Array.isArray(input))throw Error("bad");
 }catch{return json({ok:false,error:"Could not read the exact message."},400);}
 const action=input.action,requestId=String(input.request_id||"");
 const to=String(input.to||"").trim().toLowerCase(),kind=input.source_message_id?"reply":"business";
 let subject=String(input.subject||"").trim(),body=String(input.body||"").trim();
 if(!["save_draft","send"].includes(String(action))||!UUID.test(requestId)||
  input.purpose!=="business_correspondence"||input.relationship_confirmed!==true||
  (action==="send"&&input.confirmed!==true)||
  !emailRE.test(to)||to.length>254||subject.length<1||subject.length>180||/[\r\n]/.test(subject)||
  body.length<1||body.length>8000||!env.LARK_APP_SECRET)
  return json({ok:false,error:"Provide one recipient and the exact reviewed business message. Confirm the existing relationship; this is not a marketing sender."},400);
 if(/\b(?:marketing|prospecting|bulk campaign|sales campaign|cold outreach|newsletter)\b/i.test(String(input.purpose||"")))
  return json({ok:false,error:"Campaign or marketing email must use its own authorised workflow."},403);
 const source=typeof input.source_message_id==="string"?input.source_message_id.trim():"";
 if(source&&(source.length>200||/[\x00-\x1f\x7f]/.test(source)))return json({ok:false,error:"Invalid reply message."},400);
 // Never use owner correspondence to bypass the strict, existing contact-ready research rules.
 try{
  const [prospect,people,enquiries]=await Promise.all([
   env.DB.prepare("SELECT id FROM acquisition_prospects WHERE lower(contact_email)=? LIMIT 1").bind(to).first<{id:string}>(),
   env.DB.prepare("SELECT id,do_not_contact FROM people WHERE lower(email)=? LIMIT 2").bind(to).all<{id:string;do_not_contact:number}>(),
   env.DB.prepare("SELECT id,contact_consent,contact_preference,marketing_consent FROM enquiries WHERE lower(email)=? ORDER BY created_at DESC LIMIT 2").bind(to).all<{id:string;contact_consent:number;contact_preference:string;marketing_consent:number}>()
  ]);
  if(prospect)return json({ok:false,error:"This address belongs to the prospecting register. Use the existing authorised campaign, not manual mail."},403);
  if((people.results||[]).some(p=>Number(p.do_not_contact)===1))return json({ok:false,error:"This contact has a do-not-contact restriction."},403);
  if((enquiries.results||[]).length>0){
   if((enquiries.results||[]).some(e=>Number(e.contact_consent)!==1||e.contact_preference!=="email"))
    return json({ok:false,error:"This customer has restricted email permission. Use the original customer email workflow."},403);
  }
  if(/(?:noreply|no-reply|do-not-reply|donotreply)@/i.test(to))return json({ok:false,error:"This is an automated no-reply address."},403);
  const prior=await env.DB.prepare("SELECT request_id,recipient_email,message_kind,subject,body_sha256,status,provider_draft_id,provider_message_id FROM lark_manual_mail_attempts WHERE request_id=?").bind(requestId).first<any>();
  const signed=withApprovedEmailSignature(body);
  let replyHeaders:string[]=[];
  let threadId:string|null=null;
  const token=await getLarkAccessToken(env.DB,env.LARK_APP_SECRET,undefined,
   {requiredScopes:source?["mail:user_mailbox.message:readonly","mail:user_mailbox.message:send"]:["mail:user_mailbox.message:send"]});
  if(source){
   const originalResponse=await lark(ROOT+"/messages/"+encodeURIComponent(source)+"?format=metadata",token);
   const original=originalResponse.message;
   const originalSender=String(original?.head_from?.mail_address||"").trim().toLowerCase();
   if(!original||original.message_id!==source||originalSender!==to)
    return json({ok:false,error:"The source message or its sender could not be verified in Lark. Nothing sent."},409);
   const originalSubject=String(original.subject||"");
   if(subject!==subjectReply(originalSubject))return json({ok:false,error:"The original reply subject changed. Reopen the message."},409);
   const replyId=validMessageHeader(original.smtp_message_id);
   if(!replyId)return json({ok:false,error:"Lark did not provide a valid thread identifier. Use a new manually reviewed email instead."},409);
   const refs=String(original.references||"").replace(/[\r\n\t]/g," ").match(/<[^<>\s]+@[^<>\s]+>/g)||[];
   replyHeaders=["In-Reply-To: "+replyId,"References: "+[...new Set([...refs,replyId])].join(" ").slice(-998)];
   threadId=String(original.thread_id||"")||null;
  }
  const fingerprint=JSON.stringify({to,subject,signed,source,action});
  const sha=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(fingerprint)));
  const hash=[...sha].map(x=>x.toString(16).padStart(2,"0")).join("");
  if(prior){
   if(prior.body_sha256!==hash||prior.recipient_email!==to||prior.subject!==subject||prior.message_kind!==kind)
    return json({ok:false,error:"This approval reference was already used for different mail."},409);
   if(prior.status==="accepted_by_lark")return json({ok:true,already_sent:true,sent:true,provider_message_id:prior.provider_message_id,delivery_status:"accepted_by_lark"});
   if(prior.status==="draft_saved")return json({ok:true,already_drafted:true,draft_id:prior.provider_draft_id,sent:false});
   return json({ok:false,error:"An earlier attempt may have reached Lark. Check Sent and Drafts before trying another message."},409);
  }
  if(action==="send"){
   const n=await env.DB.prepare("SELECT COUNT(*) AS n FROM lark_manual_mail_attempts WHERE created_at>=datetime('now','-24 hours') AND status IN ('sending','accepted_by_lark','uncertain')").first<{n:number}>();
   if(Number(n?.n||0)>=30)return json({ok:false,error:"Manual correspondence safety limit reached (30 attempts in 24 hours). Existing outreach limits are separate."},429);
  }
  const inserted=await env.DB.prepare("INSERT OR IGNORE INTO lark_manual_mail_attempts(request_id,recipient_email,message_kind,source_message_id,subject,body_sha256,status) VALUES (?,?,?,?,?,?,?)")
   .bind(requestId,to,kind,source||null,subject,hash,action==="send"?"sending":"drafting").run();
  if(Number(inserted.meta?.changes||0)!==1)return json({ok:false,error:"This exact approval is already recorded. Check Lark before retrying."},409);
  let attemptStarted=true;
  try{
   const encoder=new TextEncoder();
   const mime=[
    "From: Energy With Mark <"+MAILBOX+">",
    "To: "+to,
    "Subject: =?UTF-8?B?"+simpleBase64(encoder.encode(subject))+"?=",
    ...replyHeaders,
    "MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",
    simpleBase64(encoder.encode(signed.replace(/\r\n?/g,"\n"))).match(/.{1,76}/g)?.join("\n")||"",""
   ].join("\n");
   const draftRes=await lark(ROOT+"/drafts",token,{
    method:"POST",headers:{"content-type":"application/json; charset=utf-8"},
    body:JSON.stringify({raw:urlBase64(encoder.encode(mime)),...(threadId?{thread_id:threadId}:{})})
   });
   const draftId=draftRes.draft?.id||draftRes.draft?.draft_id||draftRes.draft_id;
   if(!draftId)throw Error("draft_id_missing");
   await env.DB.prepare("UPDATE lark_manual_mail_attempts SET provider_draft_id=?,updated_at=CURRENT_TIMESTAMP WHERE request_id=?").bind(draftId,requestId).run();
   if(action==="save_draft"){
    await env.DB.prepare("UPDATE lark_manual_mail_attempts SET status='draft_saved',updated_at=CURRENT_TIMESTAMP WHERE request_id=?").bind(requestId).run();
    return json({ok:true,draft_id:draftId,sent:false,provider:"Lark Mail"});
   }
   const sentRes=await lark(ROOT+"/drafts/"+encodeURIComponent(draftId)+"/send",token,{method:"POST"});
   if(!sentRes.message_id)throw Error("sent_id_missing");
   await env.DB.prepare("UPDATE lark_manual_mail_attempts SET provider_message_id=?,status='accepted_by_lark',updated_at=CURRENT_TIMESTAMP WHERE request_id=?")
    .bind(sentRes.message_id,requestId).run();
   return json({ok:true,sent:true,recipient:to,subject,provider_message_id:sentRes.message_id,delivery_status:"accepted_by_lark",
    note:"Lark accepted the message. This does not establish delivery to recipient inbox."});
  }catch(err){
   if(attemptStarted)await env.DB.prepare("UPDATE lark_manual_mail_attempts SET status='uncertain',updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND status IN ('sending','drafting')").bind(requestId).run().catch(()=>{});
   console.error("Owner manual email uncertain",err instanceof Error?err.message:"unknown");
   return json({ok:false,error:"Lark may have received this request. Check Lark Sent/Drafts before retrying; no automatic retry was made."},502);
  }
 }catch(err){
  console.error("Owner manual email preflight failed",err instanceof Error?err.message:"error");
  return json({ok:false,error:"Manual correspondence could not be verified. No new send attempt is authorised."},503);
 }
};
