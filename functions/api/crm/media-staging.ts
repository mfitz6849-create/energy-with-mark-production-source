import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Exact-file media staging for existing, genuine studio video candidates only.
// Never infers rights, approves content, sends messages or publishes a post.
import {verifyPrivateMedia} from "../../private-media-verification.mjs";
import { requireOwner, type Env } from "../../_auth";
import { screenRecentStudioCandidates } from "../../studio-candidate-version-policy.mjs";
import { validateStudioLibraryItem } from "../../studio-library-intake.mjs";
import { sha256 } from "../../social-content-policy.mjs";

type MediaEnv=Env&{EWM_MEDIA?:R2Bucket};
const MAX_BYTES=12*1024*1024;
const RESPONSE_HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:RESPONSE_HEADERS});
const eligible=(RECENT_HELD_STUDIO_CANDIDATES:any[],getStudioVisualHold:any)=>screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
 .filter((c:any)=>c.eligible_for_owner_intake&&c.kind==="video")
 .filter((c:any)=>validateStudioLibraryItem(c).ok)
 .filter((c:any)=>/\.mp4$/i.test(c.library_path)&&/^[a-f0-9]{64}$/i.test(c.source_sha256))
 .map((c:any)=>({
  source_id:String(c.source_id),title:String(c.title),
  filename:String(c.library_path).split("/").pop()||"",
  sha256:String(c.source_sha256).toLowerCase(),
  visual_hold:getStudioVisualHold(c.source_sha256,c.source_id)
 }));
const mediaKey=(digest:string)=>"studio/"+digest.toLowerCase()+".mp4";
const mediaUrl=(request:Request,digest:string)=>new URL(request.url).origin+
 "/api/crm/media-preview/"+digest.toLowerCase()+".mp4";

export const onRequestGet:PagesFunction<MediaEnv>=async({request,env})=>{
 // This feature is Production-only. Branch previews must never share the live R2 bucket.
 const owner=new URL(request.url).hostname.toLowerCase()==="energywithmark.com.au"?await requireOwner(request,env):null;
 if(!owner)return json({error:"Owner sign-in is required."},401);
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,getStudioVisualHold}=policy;
  const candidates=eligible(RECENT_HELD_STUDIO_CANDIDATES,getStudioVisualHold);
  if(!env.EWM_MEDIA)return json({
   configured:false,items:candidates.map(c=>({...c,hosted:false})),
   available_to_upload:false,reason:"Private media storage needs a one-time Production connection. Your existing Library files are unchanged.",
   approval_ready:false,posting_enabled:false
  });
  const items=await Promise.all(candidates.map(async c=>{
   const object=await env.EWM_MEDIA!.head(mediaKey(c.sha256));
   const hosted=Boolean(object&&object.size>0&&object.size<=MAX_BYTES&&
     object.customMetadata?.source_id===c.source_id&&
     object.customMetadata?.sha256===c.sha256);
   return {...c,hosted,url:hosted?mediaUrl(request,c.sha256):null};
  }));
  return json({configured:true,items,available_to_upload:true,
   verified_hosted_files:items.filter(x=>x.hosted).length,approval_ready:false,
   posting_enabled:false,notice:"The hosted video is available only to the signed-in owner. It is not published, cleared for public delivery, or approved as a social post."});
 }catch{
  return json({error:"Could not verify media storage. Existing files and approvals have not changed."},503);
 }
};

export const onRequestPost:PagesFunction<MediaEnv>=async({request,env})=>{
 const address=new URL(request.url);
 const owner=address.hostname.toLowerCase()==="energywithmark.com.au"?await requireOwner(request,env):null;
 if(!owner)return json({error:"Owner sign-in is required."},401);
 if(request.headers.get("origin")!==address.origin)return json({error:"Upload must be started from the owner Social Media screen."},403);
 if(!env.EWM_MEDIA)return json({error:"Media storage is not connected in Cloudflare Pages Production."},503);
 const sourceId=String(request.headers.get("x-ewm-source-id")||"").trim();
 const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
 if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
 const {RECENT_HELD_STUDIO_CANDIDATES,getStudioVisualHold}=policy;
 const candidate=eligible(RECENT_HELD_STUDIO_CANDIDATES,getStudioVisualHold).find(c=>c.source_id===sourceId);
 if(!candidate)return json({error:"This file does not match a current saved video source. No media was uploaded."},400);
 if(candidate.visual_hold)return json({error:"This is an older video version needing final end-card correction for Facebook. The production agent must provide a revised version before this can be uploaded. Nothing was changed."},409);
 const type=(request.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
 if(!["video/mp4","application/octet-stream"].includes(type))return json({error:"Please choose the genuine finished MP4 file."},415);
 const declared=Number(request.headers.get("content-length")||0);
 if(declared>MAX_BYTES)return json({error:"This video exceeds the 12 MB limit. Use an approved smaller finished version."},413);
 if(!request.body)return json({error:"The selected file is empty."},400);
 try{
  // Bound streamed input even when Content-Length is missing or dishonest.
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let total=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>MAX_BYTES){
     await reader.cancel("video exceeds allowed size");
     return json({error:"Video must be 12 MB or smaller."},413);
    }
    chunks.push(value);
   }
  }finally{reader.releaseLock();}
  if(!total)return json({error:"The selected video was empty."},400);
  const data=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
  const body=data.buffer;
  // MP4 family requires ftyp box starting at offset 4. Reject text/HTML/ZIP
  // even if the browser supplies a video MIME type.
  if(data.length<16||String.fromCharCode(...data.slice(4,8))!=="ftyp")
   return json({error:"The selected file is not a valid MP4 container."},415);
  const digest=await sha256(data);
  if(digest!==candidate.sha256)
   return json({error:"The selected file is not the exact verified version saved in the Studio Library. No upload was made."},409);
  const key=mediaKey(digest);
  const proof={sha256:digest,source_id:sourceId,size:body.byteLength,mime:"video/mp4",kind:"verified_studio_video"};
  const old=await env.EWM_MEDIA.head(key);
  if(old){
   if(!await verifyPrivateMedia(env.EWM_MEDIA,key,proof))return json({error:"A conflicting hosted file exists. Nothing was overwritten."},409);
   return json({ok:true,already_hosted:true,source_id:sourceId,owner_preview_url:mediaUrl(request,digest),
    content_sha256:digest,bytes:body.byteLength,owner_approval:false,post_scheduled:false},200);
  }
  const stored=await env.EWM_MEDIA.put(key,body,{
   httpMetadata:{contentType:"video/mp4",cacheControl:"private, no-store",
    contentDisposition:"inline"},
   customMetadata:{source_id:sourceId,sha256:digest,source_kind:"verified_studio_video",state:"held"}
  });
  if(!stored)return json({error:"Cloudflare did not confirm the file transfer. No approval was made."},503);
  const verified=await verifyPrivateMedia(env.EWM_MEDIA,key,proof);
  if(!verified)
   return json({error:"The file transfer has not passed its storage check. Do not treat it as available."},503);
  return json({ok:true,already_hosted:false,source_id:sourceId,
   owner_preview_url:mediaUrl(request,digest),content_sha256:digest,bytes:body.byteLength,
   owner_approval:false,post_scheduled:false},201);
 }catch{
  return json({error:"The verified video could not be stored. Your original Library copy is unchanged."},503);
 }
};