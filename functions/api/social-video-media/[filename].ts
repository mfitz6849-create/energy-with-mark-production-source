import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Public only after original source/brand/rights checks AND an immutable
// existing owner video+caption approval; never exposes HELD-only videos.
import {sha256} from "../../social-content-policy.mjs";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";
import type {Env} from "../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket;DB:D1Database};
const PATTERN=/^([a-f0-9]{64})\.mp4$/;
const notFound=(status=404)=>new Response("Video not available.",{status,headers:{
 "cache-control":"public, no-store","content-type":"text/plain; charset=utf-8",
 "x-content-type-options":"nosniff","referrer-policy":"no-referrer"
}});
const releaseClear=(e:any)=>e?.brand_check==="verified_against_current_master"&&
 e?.rights_check==="cleared_with_independent_evidence";
async function read(bucket:R2Bucket,key:string){
 const head=await bucket.head(key);
 if(!head||head.size<2||head.size>4096)return null;
 const obj=await bucket.get(key);if(!obj)return null;
 try{return JSON.parse(await obj.text())}catch{return null}
}
// A v2 finished-post is approved as an immutable D1 batch, not an old
// one-click video/caption approval. The producer already completed QA; this
// read verifies only owner authority, source identity and the exact file.
async function batchApproved(env:E,digest:string,sourceId:string){
 if(!env.DB)return false;
 const url="https://energywithmark.com.au/api/social-video-media/"+digest+".mp4";
 const candidates=await env.DB.prepare("SELECT id,manifest_json,manifest_sha256,status "+
  "FROM social_batches b WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') "+
  "AND EXISTS (SELECT 1 FROM json_each(b.manifest_json,'$.items') AS i "+
  "WHERE json_extract(i.value,'$.asset_url')=? "+
  "AND json_extract(i.value,'$.asset_sha256')=?) "+
  "ORDER BY b.created_at DESC LIMIT 6").bind(url,digest).all();
 for(const row of candidates.results||[]){
  const raw=String((row as any).manifest_json||"");
  if(await sha256(raw)!==(row as any).manifest_sha256)continue;
  let manifest:any;try{manifest=JSON.parse(raw)}catch{continue}
  if(manifest?.schema!=="ewm-social-batch-v1"||manifest.batch_id!==(row as any).id||
    !Array.isArray(manifest.items)||manifest.items.length<1||manifest.items.length>10)continue;
  for(const item of manifest.items){
   if(item.media_type!=="video"||item.asset_url!==url||item.asset_sha256!==digest||
     item.studio_source_id!==sourceId)continue;
   const {item_sha256,action_key,...snapshot}=item;
   if(typeof item_sha256!=="string"||await sha256(JSON.stringify(snapshot))!==item_sha256)continue;
   if(action_key!==await sha256("ewm-social-action-v1:"+manifest.batch_id+":"+
      item.item_id+":"+item_sha256))continue;
   return true;
  }
 }
 return false;
}
async function serve(request:Request,env:E,file:string,headOnly:boolean){
 const u=new URL(request.url);
 if(u.hostname!=="energywithmark.com.au"||!env.EWM_MEDIA||!PATTERN.test(file))
  return notFound();
 const digest=PATTERN.exec(file)![1];
 try{
  const one=await env.EWM_MEDIA.head("studio/"+digest+".mp4");
  if(!one||one.size<24||one.size>12*1024*1024||one.customMetadata?.sha256!==digest||one.customMetadata?.source_kind!=="verified_studio_video"||one.httpMetadata?.contentType!=="video/mp4")return notFound();
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return notFound(503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,VIDEO_RELEASE_EVIDENCE,getStudioVisualHold}=policy;
 const sources=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
  .filter((x:any)=>x.kind==="video"&&x.eligible_for_owner_intake&&
   x.source_sha256===digest);
 // Older one-click approvals still require their exact listed source.
 // For genuinely NEW v2 media, the trusted private transfer + immutable
 // owner-approved batch is the authority; no per-post code commit is needed.
 if(sources.length>1)return notFound();
  const sourceId=String(one?.customMetadata?.source_id||"");
  const source:any=sources[0]||null;
  if(!sourceId||!/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/.test(sourceId)||
   (source&&source.source_id!==sourceId)||getStudioVisualHold(digest,sourceId)||
   !one||one.size<24||one.size>12*1024*1024||
   one.customMetadata?.source_id!==sourceId||
   one.customMetadata?.sha256!==digest||
   one.customMetadata?.source_kind!=="verified_studio_video"||
   one.httpMetadata?.contentType!=="video/mp4")return notFound();
  let approved=false;
  const bundle:any=(STUDIO_PLATFORM_CAPTION_BUNDLES as any[])
   .find(x=>source&&x.source_sha256===digest&&x.source_id===sourceId);
  const proof:any=VIDEO_RELEASE_EVIDENCE.find((x:any)=>x.source_id===bundle?.source_id);
  if(bundle&&releaseClear(proof)){
   const combined=await read(env.EWM_MEDIA,"studio/owner-one-click/latest/"+digest+".json");
   const video=await read(env.EWM_MEDIA,"studio/video-owner-review/latest/"+digest+".json");
   const captions=await read(env.EWM_MEDIA,"studio/platform-copy-review/latest/"+digest+".json");
   const exact=x=>x?.source_id===bundle.source_id&&x?.source_sha256===digest;
   const copyDigest=await sha256(JSON.stringify({schema:"ewm-platform-copy-bundle-v1",
    source_id:bundle.source_id,source_sha256:digest,posts:bundle.posts}));
   approved=(exact(combined)&&combined.decision==="owner_approved"&&
    combined.copy_bundle_sha256===copyDigest)||
    (exact(video)&&video.decision==="content_approved"&&exact(captions)&&
     captions.decision==="copy_approved"&&captions.copy_bundle_sha256===copyDigest);
  }
  if(!approved&&await batchApproved(env,digest,sourceId)){
   if(source)approved=true; // previously catalogued approved source
   else {
    // A new source also needs a real original transfer receipt; a batch
    // JSON row or modified R2 metadata alone cannot expose an MP4.
    const received=await env.DB.prepare("SELECT transfer_id FROM ewm_internal_transfer_receipts "+
     "WHERE kind='social_video' AND source_id=? AND sha256=? "+
     "AND state='verified_private' LIMIT 1").bind(sourceId,digest).first();
    approved=Boolean(received?.transfer_id);
   }
  }
  if(!approved)return notFound();
  const obj=await env.EWM_MEDIA.get("studio/"+digest+".mp4");
  if(!obj||obj.size!==one.size)return notFound();
  const bytes=new Uint8Array(await obj.arrayBuffer());
  if(bytes.length!==one.size||await sha256(bytes)!==digest||
   String.fromCharCode(...bytes.subarray(4,8))!=="ftyp")return notFound();
  return new Response(headOnly?null:bytes,{status:200,headers:{
   "content-type":"video/mp4","content-length":String(bytes.length),
   "cache-control":"public, no-store","x-content-type-options":"nosniff",
   "referrer-policy":"no-referrer","content-disposition":"inline"
  }});
 }catch{return notFound(503);}
}
export const onRequestGet:PagesFunction<E>=({request,env,params})=>
 serve(request,env,String(params.filename||""),false);
export const onRequestHead:PagesFunction<E>=({request,env,params})=>
 serve(request,env,String(params.filename||""),true);
