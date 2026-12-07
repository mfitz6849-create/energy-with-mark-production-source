import {requireOwner,type Env} from "../../../_auth";
import {getLarkAccessToken} from "../../../lark-access-token.mjs";
import {classifyMail} from "../../../../crm/communications/mail-priority-policy.mjs";
const HOSTS=new Set(["energywithmark.com.au","energy-with-mark-business.pages.dev"]);
const ROOT="https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me";
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type Item={message_id?:string;subject?:string;from_name?:string;from_email?:string;head_from?:{name?:string;mail_address?:string};
 to?:Array<{mail_address?:string}>;internal_date?:string;received_at?:string;body_preview?:string;body_plain_text?:string;
 thread_id?:string;attachments?:Array<{filename?:string;id?:string;is_inline?:boolean}>;label_ids?:string[];labels?:string[]};
const toISOString=(value:unknown):string|null=>{
 if(value===null||value===undefined||value==="")return null;
 if(typeof value==="number"||typeof value==="string"&&/^\d+$/.test(value)){
  const n=Number(value);const ms=n>1e12?n:n>1e9?n*1000:n;
  const dt=new Date(ms);return Number.isFinite(dt.getTime())?dt.toISOString():null;
 }
 if(typeof value!=="string")return null;
 const dt=new Date(value);return Number.isFinite(dt.getTime())?dt.toISOString():null;
};
const validId=(s:string)=>s.length>0&&s.length<=200&&!/[\x00-\x1f\x7f]/.test(s);
const sanitize=(v:unknown,max=300)=>String(v??"").slice(0,max);
const decodeBody=(value:unknown)=>{
 const text=typeof value==="string"?value:"";
 if(!text)return "";
 try{
  const norm=text.replace(/-/g,"+").replace(/_/g,"/");
  const bytes=atob(norm.padEnd(Math.ceil(norm.length/4)*4,"="));
  const encoded=Uint8Array.from(bytes,character=>character.charCodeAt(0));
  return new TextDecoder("utf-8",{fatal:true}).decode(encoded).slice(0,50000);
 }catch{return text.slice(0,50000);}
};
const decodeMessage=(raw:Item,folder:string)=>({
 id:sanitize(raw.message_id,200),
 thread_id:sanitize(raw.thread_id,200),
 folder,subject:sanitize(raw.subject||"(No subject)",220),
 from_email:sanitize(raw.head_from?.mail_address||raw.from_email,254),
 from_name:sanitize(raw.head_from?.name||raw.from_name,140),
 to:(raw.to||[]).slice(0,25).map(x=>sanitize(x.mail_address,254)),
 received_at:toISOString(raw.internal_date||raw.received_at),
 preview:sanitize(raw.body_preview||raw.body_plain_text,230).replace(/\s+/g," ").trim(),
 body:decodeBody(raw.body_plain_text),
 attachments:(raw.attachments||[]).slice(0,30).map(f=>({filename:sanitize(f.filename,220),id:sanitize(f.id,200),is_inline:!!f.is_inline})),
 label_ids:Array.isArray(raw.label_ids)?raw.label_ids.slice(0,25):[],
});
async function lark(url:string,token:string,options:RequestInit={}){
 const r=await fetch(url,{...options,headers:{authorization:"Bearer "+token,accept:"application/json",...(options.headers||{})}});
 let data:any;try{data=await r.json();}catch{throw Error("Provider did not return JSON");}
 if(!r.ok||data?.code!==0)throw Error("lark_http_"+String(r.status)+"_code_"+String(data?.code??"unknown").replace(/[^\w-]/g,"").slice(0,30));
 return data.data||{};
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!HOSTS.has(new URL(request.url).hostname.toLowerCase())||!(await requireOwner(request,env)))return json({ok:false,error:"Owner sign-in required."},401);
 const u=new URL(request.url);
 const folder=u.searchParams.get("folder")||"INBOX";
 if(!["INBOX","SENT","DRAFTS"].includes(folder))return json({ok:false,error:"Choose a mailbox folder."},400);
 const message=u.searchParams.get("message_id")||"";
 if(message&&!validId(message))return json({ok:false,error:"Invalid message identifier."},400);
 const cursor=u.searchParams.get("page_token")||"";
 if(cursor&&(cursor.length>1024||/[^a-zA-Z0-9_\-+=/.]/.test(cursor)))return json({ok:false,error:"Invalid mailbox page reference."},400);
 try{
  const token=await getLarkAccessToken(env.DB,env.LARK_APP_SECRET,undefined,{requiredScopes:["mail:user_mailbox.message:readonly"]});
  if(message&&folder==="DRAFTS"){
   const b=await lark(ROOT+"/drafts/"+encodeURIComponent(message)+"?format=full",token);
   const raw:Item=b.draft?.message||b.draft||b.message||b;
   return json({ok:true,message:{...decodeMessage(raw,folder),id:message},provider:"Lark Mail",read_only:true});
  }
  if(message){
   // Lark's batch_get plain_text_full avoids unsafe HTML rendering and fetches only the selected message.
   const body=await lark(ROOT+"/messages/batch_get",token,{
    method:"POST",headers:{"content-type":"application/json; charset=utf-8"},
    body:JSON.stringify({format:"plain_text_full",message_ids:[message]})
   });
   const raw=(body.messages||[]).find((x:Item)=>x.message_id===message);
   if(!raw)return json({ok:false,error:"This message could not be found in Lark."},404);
   return json({ok:true,message:decodeMessage(raw,folder),provider:"Lark Mail",read_only:true});
  }
  if(folder==="DRAFTS"){
   const listUrl=new URL(ROOT+"/drafts");
   listUrl.searchParams.set("page_size","8"); // Lark draft-get limit 10/s; never fan out 25 concurrent requests.
   if(cursor)listUrl.searchParams.set("page_token",cursor);
   const body=await lark(listUrl.toString(),token);
   const ids=(body.items||[]).map((x:any)=>typeof x==="string"?x:x?.draft_id||x?.id).filter((x:any)=>typeof x==="string"&&validId(x)).slice(0,8);
   // Draft list may be identifiers only. Fetch metadata one-by-one with a small hard cap.
   const drafts=await Promise.all(ids.map(async(id:string)=>{
    try{const res=await lark(ROOT+"/drafts/"+encodeURIComponent(id)+"?format=metadata",token);
     const x=res.draft||res;
     const raw:Item=x.message||x;
     return {...decodeMessage(raw,"DRAFTS"),id,subject:sanitize(raw.subject||"(Draft)",220),draft:true};
    }catch{return {id,folder:"DRAFTS",subject:"Draft in Lark",draft:true,preview:"Open Lark Mail to edit this draft."};}
   }));
   return json({ok:true,folder,items:drafts,has_more:!!body.has_more,next_page_token:body.page_token||null,provider:"Lark Mail",notice:"Drafts are read from Lark; use Lark to edit existing drafts."});
  }
  const listUrl=new URL(ROOT+"/messages");
  listUrl.searchParams.set("page_size","20"); // Lark messages.batch_get permits at most 20 IDs.
  listUrl.searchParams.set("folder_id",folder);
  if(cursor)listUrl.searchParams.set("page_token",cursor);
  const listing=await lark(listUrl.toString(),token);
  const ids=(listing.items||[]).map((x:any)=>typeof x==="string"?x:x?.message_id).filter((x:any)=>typeof x==="string"&&validId(x)).slice(0,20);
  if(!ids.length)return json({ok:true,folder,items:[],has_more:!!listing.has_more,next_page_token:listing.page_token||null,provider:"Lark Mail",source:"live_provider",count_in_page:0});
  let metadata:Item[]=[];
  if(ids.length){
   const batch=await lark(ROOT+"/messages/batch_get",token,{
    method:"POST",headers:{"content-type":"application/json; charset=utf-8"},
    body:JSON.stringify({format:"metadata",message_ids:ids})
   });
   metadata=(batch.messages||[]).filter((x:Item)=>x.message_id&&ids.includes(x.message_id));
  }
  const ordered=new Map(metadata.map(m=>[m.message_id,m]));
  const records=ids.map((id:string)=>ordered.get(id)).filter(Boolean).map(x=>decodeMessage(x!,folder));
  // A provider message can exist without a CRM enquiry or historical sync.
  const saved=await env.DB.prepare("SELECT message_id,enquiry_id,person_id,review_decision FROM (SELECT m.message_id,m.enquiry_id,m.person_id,COALESCE(d.decision,'reopened') AS review_decision FROM lark_mail_messages m LEFT JOIN lark_mail_review_decisions d ON d.message_id=m.message_id) WHERE message_id IN ("+ids.map(()=>"?").join(",")+")")
   .bind(...ids).all<any>().catch(()=>({results:[]}));
  const savedById=new Map((saved.results||[]).map((x:any)=>[x.message_id,x]));
  const choices=await env.DB.prepare("SELECT message_id,priority FROM lark_mail_triage WHERE message_id IN ("+ids.map(()=>"?").join(",")+")")
   .bind(...ids).all<any>().catch(()=>({results:[]}));
  const choicesById=new Map((choices.results||[]).map((x:any)=>[x.message_id,x.priority]));
  const items=records.map(m=>{
   const known:any=savedById.get(m.id)||null;
   const triage=classifyMail({...m,body_preview:m.preview,enquiry_id:known?.enquiry_id});
   const override=choicesById.get(m.id) as string|undefined;
   const priority=override|| (known?.review_decision==="not_required"?"other":triage.priority);
   return {...m,priority,mail_category:triage.category,priority_reason:override?"Owner choice":triage.reason,
    enquiry_id:known?.enquiry_id||null,manual_priority:!!override,review_decision:known?.review_decision||null};
  });
  return json({ok:true,folder,items,has_more:!!listing.has_more,next_page_token:listing.page_token||null,
   provider:"Lark Mail",source:"live_provider",count_in_page:items.length,
   notice:"Live Lark mailbox page; all messages, not only CRM-linked correspondence. Status is not a provider-confirmed delivery receipt."});
 }catch(error){
  console.error("Owner mailbox live read (redacted)",error instanceof Error?error.message:"error");
  const code=String(error instanceof Error?error.message:"").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80);
  return json({ok:false,error:/refresh|scope|authorization|401/i.test(code)?
   "Lark needs reconnecting or additional mailbox permissions. No messages were changed.":
   "Could not read the live Lark mailbox. The original mailbox remains unchanged.",code:"provider_unavailable",diagnostic:code||"unknown"},503);
 }
};
