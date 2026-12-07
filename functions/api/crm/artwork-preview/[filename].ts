// Private owner preview of exact original HELD social artwork in R2.
// Never public and never proof of image rights, caption approval or publishing.
import {requireOwner,type Env} from "../../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket};
const pattern=/^([0-9a-f]{64})\.(png|jpg)$/;
const deny=(status:number)=>new Response(status===401?"Owner sign-in required.":"Artwork not available.",{
 status,headers:{"content-type":"text/plain; charset=utf-8",
  "cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}
});
async function serve(request:Request,env:E,filename:string,headOnly:boolean){
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au")return deny(404);
 if(!await requireOwner(request,env))return deny(401);
 const match=pattern.exec(filename);
 if(!match||!env.EWM_MEDIA)return deny(404);
 const [_,sha,format]=match;
 const contentType=format==="png"?"image/png":"image/jpeg";
 try{
  const key="studio/artwork/"+sha+"."+format;
  const object=headOnly?await env.EWM_MEDIA.head(key):await env.EWM_MEDIA.get(key);
  if(!object||object.customMetadata?.sha256!==sha||
     object.customMetadata?.source_kind!=="verified_studio_artwork"||
     object.customMetadata?.state!=="held"||
     object.httpMetadata?.contentType!==contentType||
     object.size<1||object.size>8*1024*1024)return deny(404);
  if(!headOnly&&!("body" in object))return deny(404);
  return new Response(headOnly?null:(object as R2ObjectBody).body,{
   status:200,headers:{"content-type":contentType,"cache-control":"private, no-store",
    "x-content-type-options":"nosniff","referrer-policy":"no-referrer",
    "content-disposition":"inline","content-length":String(object.size)}
  });
 }catch{return deny(503);}
}
export const onRequestGet:PagesFunction<E>=({request,env,params})=>
 serve(request,env,String(params.filename||""),false);
export const onRequestHead:PagesFunction<E>=({request,env,params})=>
 serve(request,env,String(params.filename||""),true);
