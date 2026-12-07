import { requireOwner, type Env } from "../../../_auth";

// Private, no-store preview of an exact, checksum-verified HELD Studio MP4.
// R2 object checks are necessary but NOT approval, consent or publishing.
// No R2 bucket listing and no public media access before separate release gates.
type E=Env&{EWM_MEDIA?:R2Bucket};
const pattern=/^([0-9a-f]{64})\.mp4$/;
const error=(status:number)=>new Response(status===401?"Owner sign-in required.":"Video not available.",{
 status,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store",
  "x-content-type-options":"nosniff","referrer-policy":"no-referrer"}
});
const serve=async(request:Request,env:E,filename:string,head:boolean)=>{
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au")return error(404);
 const auth=await requireOwner(request,env);
 if(!auth)return error(401);
 const match=filename.match(pattern);
 if(!match||!env.EWM_MEDIA)return error(404);
 const key="studio/"+match[1]+".mp4";
 try{
  const value=head?await env.EWM_MEDIA.head(key):
   await env.EWM_MEDIA.get(key,{range:request.headers.has("range")?request.headers:undefined});
  if(!value||value.customMetadata?.sha256!==match[1]||
   value.customMetadata?.source_kind!=="verified_studio_video"||
   !["held","released"].includes(value.customMetadata?.state||"")||
   value.httpMetadata?.contentType!=="video/mp4")return error(404);
  const headers=new Headers({
   "content-type":"video/mp4","cache-control":"private, no-store",
   "x-content-type-options":"nosniff","referrer-policy":"no-referrer",
   "content-disposition":"inline","accept-ranges":"bytes","etag":value.httpEtag
  });
  const ranged=(value as any).range;
  if(ranged&&request.headers.has("range")&&Number.isSafeInteger(ranged.offset)&&Number.isSafeInteger(ranged.length)){
   headers.set("content-range","bytes "+ranged.offset+"-"+(ranged.offset+ranged.length-1)+"/"+value.size);
   headers.set("content-length",String(ranged.length));
   return new Response(head?null:("body" in value?value.body:null),{status:206,headers});
  }
  headers.set("content-length",String(value.size));
  if(!head&&!("body" in value))return error(416);
  return new Response(head?null:("body" in value?value.body:null),{status:200,headers});
 }catch{return error(503)}
};
export const onRequestGet:PagesFunction<E>=({request,env,params})=>serve(request,env,String(params.filename||""),false);
export const onRequestHead:PagesFunction<E>=({request,env,params})=>serve(request,env,String(params.filename||""),true);
