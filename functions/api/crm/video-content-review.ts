import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Private video-content review only. This endpoint cannot approve a public post
// and does not alter the immutable publishing batch approval workflow.
import {requireOwner, type Env} from "../../_auth";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";

type E=Env&{EWM_MEDIA?:R2Bucket};
type Candidate={source_id:string;title:string;sha256:string;visual_hold:boolean;combined_owner_review:boolean};
const shaPattern=/^[a-f0-9]{64}$/;
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const key=(sha:string)=>"studio/"+sha+".mp4";
const reviewKey=(sha:string)=>"studio/video-owner-review/latest/"+sha+".json";
const candidates=(RECENT_HELD_STUDIO_CANDIDATES:any[],STUDIO_PLATFORM_CAPTION_BUNDLES:any[],getStudioVisualHold:any):Candidate[]=>screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
 .filter((x:any)=>x.kind==="video"&&x.eligible_for_owner_intake===true)
 .filter((x:any)=>shaPattern.test(String(x.source_sha256||""))&&/\.mp4$/i.test(String(x.library_path||"")))
 .slice(0,80).map((x:any)=>({
   source_id:String(x.source_id),title:String(x.title),sha256:String(x.source_sha256).toLowerCase(),
   visual_hold:Boolean(getStudioVisualHold(x.source_sha256,x.source_id)),
   combined_owner_review:STUDIO_PLATFORM_CAPTION_BUNDLES.some((b:any)=>b.source_id===String(x.source_id))
 }));
async function hosted(bucket:R2Bucket,c:Candidate){
 const obj=await bucket.head(key(c.sha256));
 return Boolean(obj&&obj.size>0&&obj.size<=12*1024*1024&&
   obj.customMetadata?.sha256===c.sha256&&
   obj.customMetadata?.source_id===c.source_id&&
   obj.customMetadata?.source_kind==="verified_studio_video");
}
async function previous(bucket:R2Bucket,sha:string){
 const combined=await bucket.get("studio/owner-one-click/latest/"+sha+".json");
 if(combined){try{const d=JSON.parse(await combined.text());if(d?.source_sha256===sha&&d?.decision==="owner_approved")return {decision:"content_approved",decided_at:String(d.decided_at||""),feedback:""};
 if(d?.source_sha256===sha&&d?.decision==="changes_requested")return {decision:"changes_requested",decided_at:String(d.decided_at||""),feedback:String(d.feedback||"")};}catch{}}
 const obj=await bucket.get(reviewKey(sha));
 if(!obj)return null;
 try{
  const decision=JSON.parse(await obj.text());
  if(decision?.source_sha256!==sha||!["content_approved","changes_requested"].includes(decision?.decision))return null;
  return {decision:decision.decision,decided_at:String(decision.decided_at||""),feedback:String(decision.feedback||"")};
 }catch{return null;}
}
const ownerOnly=async(request:Request,env:E)=>{
 const u=new URL(request.url);
 return u.hostname.toLowerCase()==="energywithmark.com.au"?await requireOwner(request,env):null;
};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 const owner=await ownerOnly(request,env);
 if(!owner)return json({error:"Owner sign-in required."},401);
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,getStudioVisualHold}=policy;
  const saved=candidates(RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,getStudioVisualHold);
  if(!env.EWM_MEDIA)return json({configured:false,items:saved.map(c=>({...c,hosted:false,content_review:null})),approval_scope:"video_content_only",publication_authorized:false});
  const items=await Promise.all(saved.map(async c=>{
   const isHosted=await hosted(env.EWM_MEDIA!,c);
   return {...c,hosted:isHosted,private_preview_url:isHosted?
    new URL("/api/crm/media-preview/"+c.sha256+".mp4",request.url).href:null,
    content_review:isHosted?await previous(env.EWM_MEDIA!,c.sha256):null};
  }));
  return json({configured:true,items,approval_scope:"video_content_only",publication_authorized:false,
   notice:"Video-content decisions do not clear artwork rights, platform copy or publication."});
 }catch{return json({error:"The video review list could not be checked. Nothing was changed."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const owner=await ownerOnly(request,env);
 if(!owner)return json({error:"Owner sign-in required."},401);
 if(new URL(request.url).origin!==request.headers.get("origin"))return json({error:"Open the owner Social Media page to review a video."},403);
 if(!env.EWM_MEDIA)return json({error:"Private video storage has not been connected."},503);
 if(!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("content-type")||""))return json({error:"Invalid review request."},415);
 try{
  const maxBytes=2500;
  if(Number(request.headers.get("content-length")||0)>maxBytes)return json({error:"Review notes are too long."},413);
  if(!request.body)return json({error:"The review decision was empty."},400);
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>maxBytes){await reader.cancel("review limit exceeded");return json({error:"Review notes are too long."},413);}
    chunks.push(value);
   }
  }finally{reader.releaseLock();}
  const buffer=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.byteLength;}
  const input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer));
  const id=String(input.source_id||""),sha=String(input.source_sha256||"").toLowerCase();
  const decision=String(input.decision||""),feedback=String(input.feedback||"").trim();
  if(!["content_approved","changes_requested"].includes(decision))return json({error:"Choose Approve video or Request changes."},400);
  if(feedback.length>1200||(decision==="changes_requested"&&feedback.length<5))return json({error:"Please describe the requested changes clearly."},400);
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,getStudioVisualHold}=policy;
  const c=candidates(RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,getStudioVisualHold).find(x=>x.source_id===id&&x.sha256===sha);
  if(!c||c.visual_hold)return json({error:"This is not the current corrected video; no decision was saved."},409);
  if(c.combined_owner_review)return json({error:"This finished post uses one combined video-and-caption decision in Social Review; separate video approvals are disabled."},409);
  if(!await hosted(env.EWM_MEDIA,c))return json({error:"The exact video is not in private storage yet. No decision was saved."},409);
  const record={schema:"ewm-video-content-decision-v1",source_id:c.source_id,source_sha256:c.sha256,
   title:c.title,decision,feedback,decided_at:new Date().toISOString(),decided_by:owner.email,
   scope:"video_content_only",rights_clearance:false,platform_post_approval:false,
   publication_authorized:false,scheduled:false};
  const bytes=JSON.stringify(record);
  // Preserve each individual decision in an immutable audit object.
  const audit="studio/video-owner-review/history/"+c.sha256+"/"+crypto.randomUUID()+".json";
  await env.EWM_MEDIA.put(audit,bytes,{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  await env.EWM_MEDIA.put(reviewKey(c.sha256),bytes,{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  return json({ok:true,source_id:c.source_id,decision,decided_at:record.decided_at,
   publication_authorized:false,platform_posts_approved:false});
 }catch{return json({error:"The owner decision could not be saved. No publication occurred."},503);}
};
