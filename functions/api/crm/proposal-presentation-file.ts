import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
type AppEnv=Env&{EWM_MEDIA?:R2Bucket};
type Record={id:string;pdf_r2_key:string|null;pdf_bytes:Uint8Array|ArrayBuffer|null;pdf_filename:string;pdf_size:number;pdf_sha256:string};
const json=(x:unknown,status=400)=>Response.json(x,{status,headers:{"cache-control":"private, no-store"}});
export const onRequestGet:PagesFunction<AppEnv>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!await requireOwner(request,env))return json({error:"Owner access required."},401);
 const id=new URL(request.url).searchParams.get("id")||"";
 if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:"Choose a saved proposal."});
 try{
  const row=await env.DB.prepare("SELECT id,pdf_r2_key,pdf_bytes,pdf_filename,pdf_size,pdf_sha256 FROM proposal_presentations WHERE id=? LIMIT 1").bind(id).first<Record>();
  if(!row)return json({error:"Proposal not found."},404);
  let data:Uint8Array;
  if(row.pdf_r2_key){
   if(!env.EWM_MEDIA)return json({error:"Private proposal storage is unavailable."},503);
   const file=await env.EWM_MEDIA.get(row.pdf_r2_key);
   if(!file)return json({error:"The stored proposal could not be found."},404);
   data=new Uint8Array(await file.arrayBuffer());
  }else if(row.pdf_bytes)data=row.pdf_bytes instanceof Uint8Array?row.pdf_bytes:new Uint8Array(row.pdf_bytes);
  else return json({error:"No stored document."},404);
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
  if(data.byteLength!==row.pdf_size||data.byteLength>8_000_000||sha!==row.pdf_sha256||
    new TextDecoder().decode(data.slice(0,5))!=="%PDF-")return json({error:"The stored proposal failed integrity verification."},409);
  const filename=row.pdf_filename.replace(/[^A-Za-z0-9._-]/g,"_").slice(0,120)||"proposal.pdf";
  return new Response(data,{headers:{"content-type":"application/pdf","content-disposition":'attachment; filename="'+filename+'"',
   "cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
 }catch{return json({error:"Unable to read the private customer proposal."},503);}
};
