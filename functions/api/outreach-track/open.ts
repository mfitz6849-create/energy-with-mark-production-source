import type {Env} from "../../_auth";
import {recordEngagement} from "../../outreach-engagement.mjs";
// 1x1 transparent GIF. Always return the image, even if D1 is unavailable.
const gif=Uint8Array.from(atob("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="),c=>c.charCodeAt(0));
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url),token=url.searchParams.get("t")||"";
 if(url.hostname==="energywithmark.com.au"&&token.length<=64&&env.DB){
  try{await recordEngagement(env.DB,token,"open",request.headers.get("user-agent")||"");}
  catch{ /* tracking failures must never affect email delivery */ }
 }
 return new Response(gif,{status:200,headers:{
  "content-type":"image/gif","cache-control":"no-store, private, max-age=0",
  "referrer-policy":"no-referrer","x-content-type-options":"nosniff",
  "x-robots-tag":"noindex, nofollow"
 }});
};
