// Owner-authorised, one-video publishing test, 31 Oct 2026.
// Approval applies only to EWM_VIDEO_087's EXACT existing MP4 bytes.
// This public URL is intentionally readable by the social publishing provider.
// Other HELD media remain private; it is NOT a general release mechanism.
type MediaEnv={EWM_MEDIA?:R2Bucket};
const approvedSha="9c3de134e46a3a8e3e823a62261d6e9db1d0c79d76dcea2e8772b304fb1cf637";
const approvedSource="EWM_VIDEO_087";
const expectedBytes=3378273;
const path="studio/"+approvedSha+".mp4";
const fail=(status:number)=>new Response("Media unavailable.",{status,headers:{
 "content-type":"text/plain; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"
}});
const handle=async(request:Request,env:MediaEnv,head:boolean,filename:string)=>{
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au"||filename!=="solar-panel-cleaning.mp4"||!env.EWM_MEDIA)return fail(404);
 try{
  const obj=head?await env.EWM_MEDIA.head(path):
   await env.EWM_MEDIA.get(path,{range:request.headers.has("range")?request.headers:undefined});
  if(!obj||obj.size!==expectedBytes||obj.customMetadata?.sha256!==approvedSha||
   obj.customMetadata?.source_id!==approvedSource||
   obj.customMetadata?.source_kind!=="verified_studio_video"||
   obj.httpMetadata?.contentType!=="video/mp4"||
   obj.customMetadata?.state!=="held")return fail(404);
  const headers=new Headers({
   "content-type":"video/mp4",
   "content-disposition":"inline",
   "cache-control":"public, max-age=3600",
   "x-content-type-options":"nosniff",
   "x-robots-tag":"noindex",
   "accept-ranges":"bytes",
   "etag":obj.httpEtag,
   "access-control-allow-origin":"*"
  });
  const partial=(obj as any).range;
  if(request.headers.has("range")&&partial&&
   Number.isSafeInteger(partial.offset)&&Number.isSafeInteger(partial.length)&&
   partial.offset>=0&&partial.length>0){
   headers.set("content-length",String(partial.length));
   headers.set("content-range","bytes "+partial.offset+"-"+(partial.offset+partial.length-1)+"/"+obj.size);
   return new Response(head?null:("body" in obj?obj.body:null),{status:206,headers});
  }
  if(!head&&!("body" in obj))return fail(416);
  headers.set("content-length",String(obj.size));
  return new Response(head?null:("body" in obj?obj.body:null),{status:200,headers});
 }catch{return fail(503)}
};
export const onRequestGet:PagesFunction<MediaEnv>=({request,env,params})=>handle(request,env,false,String(params.filename||""));
export const onRequestHead:PagesFunction<MediaEnv>=({request,env,params})=>handle(request,env,true,String(params.filename||""));
