// Public delivery ONLY for an exact Studio image in a previously
// owner-approved immutable social batch. No public access to HELD-only media,
// no bucket listing, no access to other Studio images. The original stays
// marked HELD in R2; approval and revocation are checked in D1 on EVERY read.
// Scheduling and actual publishing are still independent provider workflows.
import {sha256} from "../../social-content-policy.mjs";
import {studioArtworkReference} from "../../studio-social-media-bridge.mjs";
import type {Env} from "../../_auth";
type E=Env&{DB:D1Database;EWM_MEDIA?:R2Bucket};
const PATTERN=/^([0-9a-f]{64})\.(png|jpg)$/;
const answer=(s:number)=>new Response(s===404?"Not available.":"Image service unavailable.",{
 status:s,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"public, no-store",
 "x-content-type-options":"nosniff","referrer-policy":"no-referrer"}
});
const allowedStatuses=["approved_pending_handoff","handoff_pending","reported_unverified"];
async function serve(request:Request,env:E,filename:string,headOnly:boolean){
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au")return answer(404);
 const match=PATTERN.exec(filename);
 if(!match||!env.EWM_MEDIA||!env.DB)return answer(404);
 const digest=match[1],format=match[2],
  canonical="https://energywithmark.com.au/api/social-post-media/"+filename;
 try{
  const candidates=await env.DB.prepare(
   "SELECT id,manifest_json,manifest_sha256,status FROM social_batches b WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') AND EXISTS ("+
   "SELECT 1 FROM json_each(b.manifest_json,'$.items') AS item WHERE json_extract(item.value,'$.asset_url')=? AND json_extract(item.value,'$.asset_sha256')=?) "+
   "ORDER BY b.created_at DESC LIMIT 6"
  ).bind(canonical,digest).all();
  let authorized=false;
  for(const row of candidates.results||[]){
   if(!allowedStatuses.includes(String(row.status||"")))continue;
   const raw=String(row.manifest_json||"");
   if(await sha256(raw)!==row.manifest_sha256)continue;
   let m;
   try{m=JSON.parse(raw);}catch{continue;}
   if(m.schema!=="ewm-social-batch-v1"||!Array.isArray(m.items)||m.items.length<1||m.items.length>10||m.batch_id!==row.id)continue;
   for(const item of m.items){
    if(item.asset_url!==canonical||item.asset_sha256!==digest||item.media_type!=="image")continue;
    const {item_sha256,action_key,...snapshot}=item;
    if(typeof item_sha256!=="string"||await sha256(JSON.stringify(snapshot))!==item_sha256)continue;
    if(action_key!==await sha256("ewm-social-action-v1:"+m.batch_id+":"+item.item_id+":"+item_sha256))continue;
    if(!studioArtworkReference(item.asset_url,item.asset_sha256,item.media_type)?.key)continue;
    authorized=true;break;
   }
   if(authorized)break;
  }
  if(!authorized)return answer(404);
  const key="studio/artwork/"+filename;
  const object=await env.EWM_MEDIA.get(key);
  const mime=format==="png"?"image/png":"image/jpeg";
  if(!object||object.size<24||object.size>8*1024*1024||
   object.customMetadata?.sha256!==digest||
   object.customMetadata?.source_kind!=="verified_studio_artwork"||
   object.customMetadata?.state!=="held"||
   object.httpMetadata?.contentType!==mime)return answer(404);
  // Always prove actual original file bytes, not merely user-supplied
  // catalogue SHA metadata, before making the image publicly accessible.
  const bytes=new Uint8Array(await object.arrayBuffer());
  if(bytes.length!==object.size||await sha256(bytes)!==digest)return answer(404);
  const magic=format==="png"?
   bytes.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n):
   bytes.length>=64&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(!magic)return answer(404);
  return new Response(headOnly?null:bytes,{status:200,headers:{
   "content-type":mime,"cache-control":"public, no-store",
   "x-content-type-options":"nosniff","referrer-policy":"no-referrer",
   "content-disposition":"inline","content-length":String(bytes.byteLength)
  }});
 }catch{return answer(503);}
}
export const onRequestGet:PagesFunction<E>=({request,env,params})=>
 serve(request,env,String(params.filename||""),false);
export const onRequestHead:PagesFunction<E>=({request,env,params})=>
 serve(request,env,String(params.filename||""),true);
