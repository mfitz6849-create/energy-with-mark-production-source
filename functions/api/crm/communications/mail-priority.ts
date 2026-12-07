import {requireOwner,type Env} from "../../../_auth";
const HOSTS=new Set(["energywithmark.com.au","energy-with-mark-business.pages.dev"]);
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url),origin=request.headers.get("origin");
 if(!HOSTS.has(url.hostname.toLowerCase())||origin!==url.origin||!(await requireOwner(request,env)))
  return json({ok:false,error:"Owner sign-in and same-origin access required."},403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return json({ok:false,error:"JSON required"},415);
 if(Number(request.headers.get("content-length")||0)>1500)return json({ok:false,error:"Message selection is too large."},413);
 try{
  const raw=await request.text();if(raw.length>1500)return json({ok:false,error:"Message selection is too large."},413);
  const b=JSON.parse(raw);
  const id=typeof b?.message_id==="string"?b.message_id:"";
  const priority=b?.priority;
  if(!id||id.length>200||/[\x00-\x1f\x7f]/.test(id)||!["important","normal","other"].includes(priority)||
     Object.keys(b).some(k=>!["message_id","priority"].includes(k)))return json({ok:false,error:"Choose a message and a valid priority."},400);
  // Triage does not alter Lark labels, message read state, contact basis, sends or customer records.
  const result=await env.DB.prepare("INSERT INTO lark_mail_triage(message_id,priority,decided_by,updated_at) VALUES (?,?,'owner',CURRENT_TIMESTAMP) ON CONFLICT(message_id) DO UPDATE SET priority=excluded.priority,updated_at=CURRENT_TIMESTAMP")
   .bind(id,priority).run();
  if(!result.success)return json({ok:false,error:"Priority not saved."},503);
  return json({ok:true,message_id:id,priority,mail_unchanged:true,contact_permissions_unchanged:true});
 }catch{return json({ok:false,error:"Could not record this priority. Email was not changed."},503);}
};
