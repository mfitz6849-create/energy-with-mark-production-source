// Public delivery requires a SEPARATELY released exact creative with an approval
// digest, not merely an owner-uploaded HELD studio source. No directory index.
// This route must not reveal source media before approval and rights checks.
type MediaEnv={EWM_MEDIA?:R2Bucket};
const pattern=/^([0-9a-f]{64})\.mp4$/;
const plain=(status:number)=>new Response(status===404?"Not found.":"Media unavailable.",{
 status,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store",
  "x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
const serve=async(request:Request,env:MediaEnv,filename:string,head=false)=>{
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au")return plain(404);
 const match=filename.match(pattern);
 if(!match||!env.EWM_MEDIA)return plain(404);
 const key="studio/"+match[1]+".mp4";
 try{
  const object=head?await env.EWM_MEDIA.head(key):
   await env.EWM_MEDIA.get(key,{range:request.headers.get("range")?request.headers:undefined});
  if(!object||object.customMetadata?.sha256!==match[1]||
   object.customMetadata?.state!=="released"||
   !/^[a-f0-9]{64}$/i.test(object.customMetadata?.approval_digest||"")||
   object.httpMetadata?.contentType!=="video/mp4")return plain(404);
  const h=new Headers({
   "content-type":"video/mp4",
   "cache-control":"public, max-age=31536000, immutable",
   "x-content-type-options":"nosniff",
   "referrer-policy":"no-referrer",
   "access-control-allow-origin":"https://energywithmark.com.au",
   "accept-ranges":"bytes",
   "etag":object.httpEtag,
   "content-disposition":"inline"
  });
  const range=(object as any).range;
  if(range&&request.headers.has("range")&&Number.isSafeInteger(range.offset)&&
    Number.isSafeInteger(range.length)){
   h.set("content-range","bytes "+range.offset+"-"+(range.offset+range.length-1)+"/"+object.size);
   h.set("content-length",String(range.length));
   return new Response(head?null:"body" in object?object.body:null,{status:206,headers:h});
  }
  h.set("content-length",String(object.size));
  if(!head&&!("body" in object))return plain(416);
  return new Response(head?null:"body" in object?object.body:null,{status:200,headers:h});
 }catch{return plain(503)}
};
export const onRequestGet:PagesFunction<MediaEnv>=({request,env,params})=>
 serve(request,env,String(params.filename||""));
export const onRequestHead:PagesFunction<MediaEnv>=({request,env,params})=>
 serve(request,env,String(params.filename||""),true);
