import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Private, exact-version caption review for already-held Studio video assets.
// No rights release, public media access, provider scheduling or publishing here.
import {requireOwner,type Env} from "../../_auth";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";
import {sha256} from "../../social-content-policy.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
type CaptionBundle={source_id:string;source_sha256:string;title:string;posts:Record<string,{title:string;body:string;made_for_kids?:boolean}>;illustration_notice:string;source_caption_file:string;rights_clearance:string;brand_master_match:string};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const mp4Key=(sha:string)=>"studio/"+sha+".mp4";
const decisionKey=(sha:string)=>"studio/platform-copy-review/latest/"+sha+".json";
const shaPattern=/^[a-f0-9]{64}$/;
const currentCandidates=(RECENT_HELD_STUDIO_CANDIDATES:any[])=>new Map(screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
 .filter((x:any)=>x.kind==="video"&&x.eligible_for_owner_intake===true)
 .map((x:any)=>[String(x.source_id),x] as const));
async function exactHosted(bucket:R2Bucket,bundle:CaptionBundle,candidate:any,getStudioVisualHold:any){
 if(!candidate||candidate.source_sha256!==bundle.source_sha256||!shaPattern.test(bundle.source_sha256)
    ||getStudioVisualHold(bundle.source_sha256,bundle.source_id))return false;
 const media=await bucket.head(mp4Key(bundle.source_sha256));
 return Boolean(media&&media.size>0&&media.size<=12*1024*1024&&
  media.customMetadata?.source_id===bundle.source_id&&
  media.customMetadata?.sha256===bundle.source_sha256&&
  media.customMetadata?.source_kind==="verified_studio_video");
}
async function videoApproved(bucket:R2Bucket,bundle:CaptionBundle){
 const combined=await bucket.get("studio/owner-one-click/latest/"+bundle.source_sha256+".json");
 if(combined){try{const c=JSON.parse(await combined.text());if(c?.source_id===bundle.source_id&&c?.source_sha256===bundle.source_sha256&&c?.copy_bundle_sha256===await copyHash(bundle)&&c?.decision==="owner_approved")return true;}catch{}}
 const review=await bucket.get("studio/video-owner-review/latest/"+bundle.source_sha256+".json");
 if(!review)return false;
 try{
  const value=JSON.parse(await review.text());
  return value?.source_sha256===bundle.source_sha256&&
   value?.source_id===bundle.source_id&&value?.decision==="content_approved";
 }catch{return false;}
}
const copyHash=(bundle:CaptionBundle)=>sha256(JSON.stringify({
 schema:"ewm-platform-copy-bundle-v1",source_id:bundle.source_id,
 source_sha256:bundle.source_sha256,posts:bundle.posts
}));
async function latest(bucket:R2Bucket,sha:string,expected:string){
 const combined=await bucket.get("studio/owner-one-click/latest/"+sha+".json");
 if(combined){try{const c=JSON.parse(await combined.text());if(c?.source_sha256===sha&&c?.copy_bundle_sha256===expected&&c?.decision==="owner_approved")return {decision:"copy_approved",decided_at:c.decided_at,feedback:""};
 if(c?.source_sha256===sha&&c?.copy_bundle_sha256===expected&&c?.decision==="changes_requested")return {decision:"changes_requested",decided_at:c.decided_at,feedback:c.feedback||""};}catch{}}
 const current=await bucket.get(decisionKey(sha));
 if(!current)return null;
 try{
  const d=JSON.parse(await current.text());
  if(d?.source_sha256!==sha||d?.copy_bundle_sha256!==expected||
    !["copy_approved","changes_requested"].includes(d.decision))return null;
  return {decision:d.decision,decided_at:d.decided_at,feedback:d.feedback||""};
 }catch{return null;}
}
const ownerOnly=(request:Request,env:E)=>new URL(request.url).hostname.toLowerCase()==="energywithmark.com.au"?
 requireOwner(request,env):Promise.resolve(null);
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await ownerOnly(request,env))return json({error:"Owner access required."},401);
 if(!env.EWM_MEDIA)return json({configured:false,bundles:[],note:"Private video storage is not connected."});
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,getStudioVisualHold}=policy;
  const candidates=currentCandidates(RECENT_HELD_STUDIO_CANDIDATES);
  const bundles=await Promise.all((STUDIO_PLATFORM_CAPTION_BUNDLES as CaptionBundle[]).map(async b=>{
   const hosted=await exactHosted(env.EWM_MEDIA!,b,candidates.get(b.source_id),getStudioVisualHold);
   const video_content_approved=hosted&&await videoApproved(env.EWM_MEDIA!,b);
   const bundle_sha256=await copyHash(b);
   const decision=hosted?await latest(env.EWM_MEDIA!,b.source_sha256,bundle_sha256):null;
   return {source_id:b.source_id,title:b.title,source_sha256:b.source_sha256,copy_bundle_sha256:bundle_sha256,
    source_caption_file:b.source_caption_file,illustration_notice:b.illustration_notice,
    rights_clearance:b.rights_clearance,brand_master_match:b.brand_master_match,
    posts:b.posts,hosted,video_content_approved,copy_review:decision,
    combined_owner_review:true,
    private_preview_url:hosted?new URL("/api/crm/media-preview/"+b.source_sha256+".mp4",request.url).href:null,
    ready_for_copy_review:Boolean(hosted&&video_content_approved),publisher_release_authorized:false};
  }));
  return json({configured:true,bundles,stage:"private_platform_caption_review",rights_clearance:false,
   finished_public_platform_variants:0,posts_scheduled:0,posts_published:0});
 }catch{return json({error:"The caption review list could not be verified."},503);}
};
async function readRequest(request:Request){
 if(Number(request.headers.get("content-length")||0)>1800)throw Error("Review note exceeds the size limit.");
 if(!request.body)throw Error("Review decision is empty.");
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>1800){await reader.cancel();throw Error("Review note exceeds the size limit.");}
   chunks.push(value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;
 for(const part of chunks){bytes.set(part,at);at+=part.byteLength;}
 const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid review decision.");
 return value;
}
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const owner=await ownerOnly(request,env);
 if(!owner)return json({error:"Owner access required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Use the signed-in Social Media review page."},403);
 if(!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("content-type")||""))return json({error:"Invalid review request."},415);
 if(!env.EWM_MEDIA)return json({error:"Private video storage unavailable."},503);
 try{
  const v=await readRequest(request);
  const sourceId=String(v.source_id||"");
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,getStudioVisualHold}=policy;
  const b=(STUDIO_PLATFORM_CAPTION_BUNDLES as CaptionBundle[]).find(x=>x.source_id===sourceId);
  if(!b)return json({error:"The requested caption set was not found."},404);
  if(STUDIO_PLATFORM_CAPTION_BUNDLES.some((x:any)=>x.source_id===sourceId))
   return json({error:"This finished post uses the single combined video-and-caption decision in Social Review; separate caption approvals are disabled."},409);
  const supplied=String(v.copy_bundle_sha256||"").toLowerCase();
  const expected=await copyHash(b);
  if(!shaPattern.test(supplied)||supplied!==expected)return json({error:"The captions have changed. Refresh and review the exact new copy."},409);
  const decision=String(v.decision||"");
  const feedback=String(v.feedback||"").trim();
  if(!["copy_approved","changes_requested"].includes(decision)||feedback.length>800||
   (decision==="changes_requested"&&feedback.length<5))return json({error:"Choose an approval or give clear change instructions."},400);
  const candidates=currentCandidates(RECENT_HELD_STUDIO_CANDIDATES);
  if(!await exactHosted(env.EWM_MEDIA,b,candidates.get(b.source_id),getStudioVisualHold)||
     !await videoApproved(env.EWM_MEDIA,b))return json({error:"The exact hosted video must have a saved content approval first."},409);
  const last=await latest(env.EWM_MEDIA,b.source_sha256,expected);
  if(last?.decision==="changes_requested"&&decision==="copy_approved")
   return json({error:"Changes were requested. A revised caption set must be prepared before approval."},409);
  const record={schema:"ewm-platform-caption-decision-v1",source_id:b.source_id,source_sha256:b.source_sha256,
   copy_bundle_sha256:expected,decision,feedback,decided_by:owner.email,decided_at:new Date().toISOString(),
   reviewed_platforms:["facebook","instagram","tiktok","youtube"],
   scope:"caption_copy_only",rights_clearance:false,brand_match_clearance:false,
   finished_post_approval:false,publication_authorized:false,provider_scheduling_authorized:false};
  const bytes=JSON.stringify(record);
  const auditKey="studio/platform-copy-review/history/"+b.source_sha256+"/"+crypto.randomUUID()+".json";
  const history=await env.EWM_MEDIA.put(auditKey,bytes,{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  if(!history)throw Error("Audit save was not confirmed.");
  const saved=await env.EWM_MEDIA.put(decisionKey(b.source_sha256),bytes,{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  if(!saved)throw Error("Review save was not confirmed.");
  const readback=await latest(env.EWM_MEDIA,b.source_sha256,expected);
  if(readback?.decision!==decision)return json({error:"The decision could not be verified after saving."},503);
  return json({ok:true,source_id:b.source_id,decision,copy_bundle_sha256:expected,
    publication_authorized:false,scheduling_authorized:false,rights_cleared:false});
 }catch(e){return json({error:e instanceof Error?e.message:"The caption review could not be saved."},400);}
};
