// The owner's ONE-CLICK manual posting confirmation from the guided live CRM.
// Records an owner REPORT, never an independently verified platform publication.
// The action key is held from repeat handoff until provider reconciliation.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {sha256} from "../../social-content-policy.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const PREFIX="social/manual-owner-reports/v1/";
const WORK="social/work-schedule-receipts/v1/";
const HASH=/^[a-f0-9]{64}$/i,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const send=(data:unknown,status=200)=>Response.json(data,{status,headers:HEADERS});
const auth=async(request:Request,env:E)=>isOwnerApplicationHost(new URL(request.url).hostname)&&!!(await requireOwner(request,env));
const hostMatches=(url:string,platform:string)=>{
 const hosts:Record<string,string[]>={facebook:["facebook.com","fb.com"],instagram:["instagram.com"],
  tiktok:["tiktok.com"],youtube:["youtube.com","youtu.be"],linkedin:["linkedin.com"]};
 try{const u=new URL(url);return u.protocol==="https:"&&!u.username&&!u.password&&
   (hosts[platform]||[]).some(d=>u.hostname===d||u.hostname.endsWith("."+d));}catch{return false;}
};
const key=(action:string)=>PREFIX+action.toLowerCase()+".json";
const getReport=async(env:E,action:string)=>{
 const o=await env.EWM_MEDIA!.get(key(action));
 return o?await o.json():null;
};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return send({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return send({error:"Private media receipts unavailable."},503);
 const action=new URL(request.url).searchParams.get("action_key")||"";
 if(!HASH.test(action))return send({error:"Invalid approved item reference."},400);
 try{return send({ok:true,report:await getReport(env,action),verification:"owner_reported_unverified"});}
 catch{return send({error:"Unable to check the manual report."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return send({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return send({error:"Use the signed-in CRM."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return send({error:"Expected JSON."},415);
 if(!env.DB||!env.EWM_MEDIA)return send({error:"CRM receipt storage is unavailable."},503);
 if(Number(request.headers.get("content-length")||0)>5000)return send({error:"Request too large."},413);
 try{
  const body=await request.text();if(body.length>5000)return send({error:"Request too large."},413);
  const input=JSON.parse(body) as Record<string,unknown>;
  const batch=String(input.batch_id||""),itemId=String(input.item_id||"");
  const action=String(input.action_key||"").toLowerCase(),itemHash=String(input.item_sha256||"").toLowerCase();
  const outcome=String(input.outcome||"");
  if(!UUID.test(batch)||!UUID.test(itemId)||!HASH.test(action)||!HASH.test(itemHash)||
    !["scheduled","published"].includes(outcome)||input.confirmed!==true)
   return send({error:"Choose a valid approved post and confirm what you actually did."},400);
  const prior=await getReport(env,action);
  if(prior)return send({ok:true,already_recorded:true,report:prior,verification:"owner_reported_unverified"});
  const saved=await env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256 FROM social_batches WHERE id=? LIMIT 1").bind(batch).first<any>();
  if(!saved||!["approved_pending_handoff","handoff_pending","reported_unverified"].includes(saved.status)||
   await sha256(saved.manifest_json)!==saved.manifest_sha256)
   return send({error:"The original owner-approved batch cannot be verified. No confirmation saved."},409);
  const manifest=JSON.parse(saved.manifest_json);
  if(manifest.schema!=="ewm-social-batch-v1"||manifest.batch_id!==batch)return send({error:"Approved manifest mismatch."},409);
  const item=manifest.items?.find((x:any)=>x.item_id===itemId);
  if(!item||item.item_sha256!==itemHash||item.action_key!==action)
   return send({error:"This post differs from the original approval. Nothing saved."},409);
  const {item_sha256,action_key,...snapshot}=item;
  if(await sha256(JSON.stringify(snapshot))!==itemHash||
    await sha256("ewm-social-action-v1:"+batch+":"+itemId+":"+itemHash)!==action)
   return send({error:"The approved post fingerprint is invalid."},409);
  // Do not create a new owner report after existing provider or Work evidence.
  const provider=await env.DB.prepare("SELECT item_id FROM social_provider_receipts WHERE batch_id=? AND item_id=? LIMIT 1")
   .bind(batch,itemId).first<any>();
  const work=await env.EWM_MEDIA.head(WORK+action+".json");
  if(provider||["scheduled","published"].includes(String(work?.customMetadata?.outcome||"")))
   return send({error:"There is already a provider or Work scheduling record. Check it before reporting a second posting."},409);
  const requestedUrl=String(input.provider_url||"").trim();
  if(requestedUrl&&(requestedUrl.length>1500||!hostMatches(requestedUrl,String(item.platform))))
   return send({error:"The optional link must be a real URL on the selected social platform."},400);
  const postId=String(input.provider_post_id||"").trim();
  if(postId.length>250||/[\x00-\x1f\x7f]/.test(postId))
   return send({error:"The optional platform post ID is invalid."},400);
  const now=new Date();
  if(outcome==="published"&&Date.parse(item.publish_at)>now.getTime()+60000)
   return send({error:"The approved publishing date has not arrived. Choose Scheduled if you scheduled it for later."},409);
  const report={schema:"ewm-manual-owner-post-v1",batch_id:batch,item_id:itemId,item_sha256:itemHash,action_key:action,
   asset_sha256:item.asset_sha256,platform:item.platform,approved_publish_at:item.publish_at,
   outcome,provider:"native_manual",provider_url:requestedUrl||null,provider_post_id:postId||null,
   reported_at:now.toISOString(),verification:"owner_reported_unverified",provider_verified:false,
   next_action:"Independently check the provider post or scheduling record; never submit this action again until reconciled."};
  await env.EWM_MEDIA.put(key(action),JSON.stringify(report),{httpMetadata:{contentType:"application/json"},
   customMetadata:{outcome,verification:"owner_reported_unverified",action_key:action}});
  return send({ok:true,report,verification:"owner_reported_unverified",
   note:"Your report was saved. This is NOT independent proof of a scheduled or published post."});
 }catch{return send({error:"Could not save the owner report. No publication has been assumed."},503);}
};
