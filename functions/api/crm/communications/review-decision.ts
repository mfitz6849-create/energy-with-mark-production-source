import {requireOwner,type Env} from "../../../_auth";
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 if(new URL(request.url).hostname!=="energywithmark.com.au"||
    request.headers.get("origin")!=="https://energywithmark.com.au"||
    !request.headers.get("content-type")?.startsWith("application/json")||
    !(await requireOwner(request,env)))return json({error:"Owner sign-in required."},403);
 try{
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>1000)return json({error:"Request too large."},413);
  const b=JSON.parse(raw),id=typeof b?.message_id==="string"?b.message_id.trim():"";
  if(!id||id.length>200||/[\u0000-\u001f\u007f]/.test(id)||
     !["not_required","reopened"].includes(b.decision)||
     Object.keys(b).some(k=>!["message_id","decision"].includes(k)))
   return json({error:"Choose an unlinked Inbox message."},400);
  const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='lark_mail_review_decisions'").first();
  if(!table)return json({error:"Enable task decisions first."},409);
  const item=await env.DB.prepare("SELECT folder_id,enquiry_id,subject FROM lark_mail_messages WHERE message_id=? LIMIT 1")
   .bind(id).first<{folder_id:string;enquiry_id:string|null;subject:string}>();
  if(!item||item.folder_id!=="INBOX"||item.enquiry_id)return json({error:"This item is not an unlinked Inbox review. Reload Today."},409);
  if(b.decision==="not_required"&&/unsubscribe|opt.?out|stop contacting|complaint|urgent|safety|emergency/i.test(item.subject||""))
   return json({error:"This message could need attention. Open it in Messages."},409);
  const reason=b.decision==="not_required"?"test_or_unrelated":"restored";
  await env.DB.prepare("INSERT INTO lark_mail_review_decisions(message_id,decision,reason,decided_at,decided_by) VALUES(?,?,?,?,'owner') ON CONFLICT(message_id) DO UPDATE SET decision=excluded.decision,reason=excluded.reason,decided_at=excluded.decided_at,decided_by='owner'")
   .bind(id,b.decision,reason,new Date().toISOString()).run();
  return json({ok:true,stored:true,mail_unchanged:true});
 }catch{return json({error:"Could not record this decision. The original email is unchanged."},503)}
};