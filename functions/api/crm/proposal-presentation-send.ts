import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {getLarkAccessToken} from "../../lark-access-token.mjs";
import {withApprovedEmailSignature} from "../../owner-signature.mjs";
type AppEnv=Env&{EWM_MEDIA?:R2Bucket};
type Doc={id:string;enquiry_id:string;opportunity_id:string;internal_project_ref:string;proposal_version:string;pdf_filename:string;
 pdf_sha256:string;pdf_size:number;pdf_r2_key:string|null;pdf_bytes:Uint8Array|ArrayBuffer|null;customer_proposal_url:string;
 email_subject:string|null;email_body:string|null;email_generation:string;send_status:string;provider_message_id:string|null;
 recipient_email?:string};
type Customer={id:string;email:string;contact_consent:number;identity_review_required:number;contact_preference:string;status:string;do_not_contact:number};
const MAILBOX="mark@energywithmark.com.au",ROOT="https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me";
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const fail=(error:string,status=400)=>json({ok:false,error,sent:false},status);
const b64=(bytes:Uint8Array)=>{
 let s="";for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(s);
};
const urlsafeb64=(b:Uint8Array)=>b64(b).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const wrap=(s:string)=>s.match(/.{1,76}/g)?.join("\r\n")||"";
export const onRequestPost:PagesFunction<AppEnv>=async({request,env})=>{
 const u=new URL(request.url);
 if(!isOwnerApplicationHost(u.hostname)||!await requireOwner(request,env))return fail("Owner sign-in required.",401);
 if(request.headers.get("origin")!==u.origin)return fail("Same-origin approval required.",403);
 if(!request.headers.get("content-type")?.includes("application/json"))return fail("JSON required.",415);
 let data:any;
 try{const raw=await request.text();if(raw.length>3000)throw Error();data=JSON.parse(raw);}catch{return fail("Could not read the exact approval.");}
 const id=typeof data.id==="string"?data.id:"";
 if(data.action!=="approve_and_send"||data.approved!==true||!/^[0-9a-f-]{36}$/i.test(id))
  return fail("Select the exact proposal and approve its customer delivery.");
 let deliveryStarted=false;
 try{
  const doc=await env.DB.prepare("SELECT * FROM proposal_presentations WHERE id=? LIMIT 1").bind(id).first<Doc>();
  if(!doc)return fail("Proposal not found.",404);
  if(doc.send_status==="accepted_by_lark")return json({ok:true,already_sent:true,sent:true,provider_message_id:doc.provider_message_id,delivery_status:"accepted_by_lark"});
  if(doc.send_status!=="not_sent")return fail("A previous delivery attempt is pending or uncertain. Check Lark Sent; do not send the same proposal again.",409);
  const c=await env.DB.prepare("SELECT e.id,e.email,e.contact_consent,e.identity_review_required,e.contact_preference,e.status,p.do_not_contact FROM enquiries e JOIN people p ON p.id=e.person_id WHERE e.id=? LIMIT 1")
   .bind(doc.enquiry_id).first<Customer>();
  if(!c||c.contact_consent!==1||c.identity_review_required!==0||c.do_not_contact!==0||
    c.contact_preference!=="email"||["declined","closed","closed_not_proceeding"].includes(c.status.toLowerCase()))
   return fail("Customer identity, contact permission or active enquiry status prevents proposal sending.",409);
  const recipient=c.email.trim().toLowerCase();
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipient)||/\.(?:invalid|example|test)$/i.test(recipient))return fail("The customer email is not deliverable. Synthetic test addresses cannot be sent proposals.",409);
  if(!doc.email_subject||!doc.email_body||!doc.email_body.includes(doc.customer_proposal_url)||
    !/(?:no purchase obligation|no obligation to proceed|no obligation just from receiving)/i.test(doc.email_body)||
    !["ai_generated","safe_template"].includes(doc.email_generation))return fail("Prepare and review the exact customer proposal email first.",409);
  const sends=await env.DB.prepare("SELECT COUNT(*) AS n FROM proposal_presentations WHERE send_status IN ('sending','accepted_by_lark','uncertain') AND owner_approved_at>=datetime('now','-24 hours')").first<{n:number}>();
  if(Number(sends?.n||0)>=10)return fail("The manual proposal send safety limit (10 attempts in 24 hours) has been reached. No customer email sent.",429);
  if(!env.LARK_APP_SECRET)return fail("The Lark sender is not configured.",503);
  // Authenticate sender before recording an irreversible attempt.
  const token=await getLarkAccessToken(env.DB,env.LARK_APP_SECRET,undefined,{requiredScopes:["mail:user_mailbox.message:send"]});
  const guard=await env.DB.prepare("UPDATE proposal_presentations SET send_status='sending',owner_approved_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND send_status='not_sent' AND accepted_at IS NULL")
   .bind(id).run();
  if(Number(guard.meta?.changes||0)!==1)return fail("The delivery state changed. Refresh before taking another action.",409);
  deliveryStarted=true;
  const received=doc.pdf_r2_key?await env.EWM_MEDIA?.get(doc.pdf_r2_key):null;
  if(doc.pdf_r2_key&&!received)throw Error("private_pdf_unavailable");
  const pdf=doc.pdf_r2_key?new Uint8Array(await received!.arrayBuffer()):
    (doc.pdf_bytes instanceof Uint8Array?doc.pdf_bytes:new Uint8Array(doc.pdf_bytes||new ArrayBuffer(0)));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pdf)),x=>x.toString(16).padStart(2,"0")).join("");
  if(digest!==doc.pdf_sha256||pdf.byteLength!==doc.pdf_size||pdf.byteLength>8_000_000||
    new TextDecoder().decode(pdf.slice(0,5))!=="%PDF-")throw Error("pdf_integrity_failed");
  const encoder=new TextEncoder();
  const boundary="ewm_proposal_"+crypto.randomUUID().replace(/-/g,"");
  const filename=doc.pdf_filename.replace(/[^A-Za-z0-9._-]/g,"_").slice(0,120);
  const content=withApprovedEmailSignature(doc.email_body);
  // MIME multipart/mixed: human-readable explanatory text + the *exact* owner-uploaded PDF.
  const mime=[
    "From: Energy With Mark <"+MAILBOX+">","To: "+recipient,
    "Subject: =?UTF-8?B?"+b64(encoder.encode(doc.email_subject))+"?=",
    "MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"',"",
    "--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",
    wrap(b64(encoder.encode(content))),"",
    "--"+boundary,'Content-Type: application/pdf; name="'+filename+'"',
    "Content-Transfer-Encoding: base64",'Content-Disposition: attachment; filename="'+filename+'"',"",
    wrap(b64(pdf)),"","--"+boundary+"--",""
  ].join("\r\n");
  const calls=async(url:string,options:RequestInit)=>{
   const resp=await fetch(url,{...options,headers:{authorization:"Bearer "+token,accept:"application/json",...(options.headers||{})}});
   const res=await resp.json().catch(()=>null) as any;
   if(!resp.ok||res?.code!==0)throw Error("lark_"+String(res?.code??resp.status));
   return res.data||{};
  };
  const drafted=await calls(ROOT+"/drafts",{method:"POST",headers:{"content-type":"application/json; charset=utf-8"},
   body:JSON.stringify({raw:urlsafeb64(encoder.encode(mime))})});
  const draftId=drafted.draft?.id||drafted.draft?.draft_id||drafted.draft_id;
  if(!draftId)throw Error("lark_draft_id_missing");
  await env.DB.prepare("UPDATE proposal_presentations SET provider_draft_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND send_status='sending'").bind(String(draftId),id).run();
  const sent=await calls(ROOT+"/drafts/"+encodeURIComponent(String(draftId))+"/send",{method:"POST"});
  const sentId=sent.message_id||sent.message?.id;
  if(typeof sentId!=="string"||!sentId)throw Error("lark_message_id_missing");
  await env.DB.prepare("UPDATE proposal_presentations SET send_status='accepted_by_lark',provider_message_id=?,sent_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND send_status='sending'")
   .bind(sentId,id).run();
  await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'proposal_customer_send_accepted',?,?,CURRENT_TIMESTAMP)")
   .bind("proposal_sent_provider_"+id,doc.enquiry_id,doc.opportunity_id,"Lark accepted one exact owner-approved OpenSolar proposal message with attached PDF",
    JSON.stringify({workflow:"proposal_presentation/v1",presentation_id:id,provider_message_id:sentId,recipient,proposal_url:doc.customer_proposal_url,filename:doc.pdf_filename,sha256:doc.pdf_sha256,acceptance_or_delivery_to_inbox_verified:false})).run();
  return json({ok:true,sent:true,provider_message_id:sentId,delivery_status:"accepted_by_lark",actual_recipient:recipient,
   pdf_attachment_included:true,notice:"Lark accepted the approved message and PDF. Recipient inbox delivery has not been independently verified."});
 }catch(err){
  if(deliveryStarted)await env.DB.prepare("UPDATE proposal_presentations SET send_status='uncertain',updated_at=CURRENT_TIMESTAMP WHERE id=? AND send_status='sending'")
   .bind(id).run().catch(()=>{});
  console.error("Proposal send",err instanceof Error?err.message:"error");
  return fail(deliveryStarted?"The send outcome is uncertain. Check Lark Sent before taking any further action. No automatic retry is allowed.":
   "Could not verify Lark permissions or the proposal. Nothing was sent.",deliveryStarted?502:503);
 }
};
