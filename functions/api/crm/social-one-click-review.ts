import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// One decision per finished video + four-caption set. Owner-only, immutable review.
// This endpoint never clears usage rights, schedules, or publishes media.
import {requireOwner,type Env} from "../../_auth";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";
import {sha256} from "../../social-content-policy.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket;DB:D1Database};
type B={source_id:string;source_sha256:string;title:string;original_video_id?:string;original_video_sha256?:string;posts:Record<string,{title:string;body:string}>;illustration_notice:string};
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const hex=/^[a-f0-9]{64}$/;
const current=(RECENT_HELD_STUDIO_CANDIDATES:any[])=>new Map(screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
 .filter((c:any)=>c.kind==="video"&&c.eligible_for_owner_intake===true)
 .map((c:any)=>[String(c.source_id),c]));
const combinedKey=(hash:string)=>"studio/owner-one-click/latest/"+hash+".json";
const videoKey=(hash:string)=>"studio/video-owner-review/latest/"+hash+".json";
const captionKey=(hash:string)=>"studio/platform-copy-review/latest/"+hash+".json";
async function digest(b:B){return sha256(JSON.stringify({schema:"ewm-platform-copy-bundle-v1",source_id:b.source_id,source_sha256:b.source_sha256,posts:b.posts}));}
async function read(bucket:R2Bucket,key:string){
 const obj=await bucket.head(key);if(!obj||obj.size<2||obj.size>4000)return null;
 try{const response=await bucket.get(key);return response?JSON.parse(await response.text()):null;}catch{return null;}
}
async function mediaReady(bucket:R2Bucket,b:B,candidate:any,getStudioVisualHold:any){
 if(!candidate||candidate.source_sha256!==b.source_sha256||!hex.test(b.source_sha256)||
  getStudioVisualHold(b.source_sha256,b.source_id))return false;
 const o=await bucket.head("studio/"+b.source_sha256+".mp4");
 return Boolean(o&&o.size>0&&o.size<=12*1024*1024&&
  o.customMetadata?.source_id===b.source_id&&o.customMetadata?.sha256===b.source_sha256&&
  o.customMetadata?.source_kind==="verified_studio_video");
}
async function readStatus(bucket:R2Bucket,b:B,copyDigest:string){
 const combined=await read(bucket,combinedKey(b.source_sha256));
 if(combined?.source_id===b.source_id&&combined?.source_sha256===b.source_sha256&&
  combined?.copy_bundle_sha256===copyDigest&&
  ["owner_approved","changes_requested"].includes(combined?.decision)){
   return {state:combined.decision==="owner_approved"?"approved":"changes_requested",feedback:combined.feedback||"",
    decided_at:combined.decided_at||"",basis:"one_click"};
 }
 const [v,c]=await Promise.all([read(bucket,videoKey(b.source_sha256)),read(bucket,captionKey(b.source_sha256))]);
 if(v?.source_id===b.source_id&&v?.source_sha256===b.source_sha256&&v?.decision==="content_approved"&&
  c?.source_id===b.source_id&&c?.source_sha256===b.source_sha256&&
  c?.copy_bundle_sha256===copyDigest&&c?.decision==="copy_approved")
  return {state:"approved",feedback:"",decided_at:c.decided_at||v.decided_at||"",basis:"existing_saved_decisions"};
 if(v?.decision==="changes_requested"||c?.decision==="changes_requested")
  return {state:"changes_requested",feedback:c?.feedback||v?.feedback||"",decided_at:"",basis:"existing_saved_decisions"};
 return {state:"needs_review",feedback:"",decided_at:"",basis:"not_recorded"};
}
// Read-only, bounded match between verified private Lark files and exact video sources.
// Receipts cannot grant a post approval, media rights, scheduling or publication.
async function verifiedVideoTransfers(env:E):Promise<{
 state:"available"|"unavailable";sources:Map<string,string>;unmatched_keys:Set<string>;
}>{
 const sources=new Map<string,string>(),unmatched_keys=new Set<string>();
 try{
  const present=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ewm_internal_transfer_receipts' LIMIT 1").first<{name:string}>();
  if(!present?.name)return {state:"unavailable",sources,unmatched_keys};
  const rows=await env.DB.prepare("SELECT source_id,sha256,received_at FROM ewm_internal_transfer_receipts "+
   "WHERE kind='social_video' AND state='verified_private' ORDER BY received_at DESC LIMIT 100")
   .all<{source_id:string|null;sha256:string;received_at:string}>();
  if(rows.success===false)return {state:"unavailable",sources,unmatched_keys};
  for(const row of rows.results||[]){
   const id=String(row.source_id||"").trim(),hash=String(row.sha256||"").toLowerCase();
   if(!id||!hex.test(hash))continue;
   const key=id+"|"+hash;
   if(!sources.has(key))sources.set(key,String(row.received_at||""));
   unmatched_keys.add(key);
  }
  return {state:"available",sources,unmatched_keys};
 }catch{return {state:"unavailable",sources,unmatched_keys};}
}
const releaseHoldReasons=(e:any,b:B)=>{
 const reasons:string[]=[];
 if(!e)return ["Release evidence is not recorded for this exact source."];
 if(e.source_sha256!==b.source_sha256)reasons.push("Producer evidence must identify this exact media fingerprint.");
 if(e.brand_check==="must_correct_logo_before_release")
  reasons.push(e.brand_reason||"The exact video needs the approved logo before release.");
 else if(e.brand_check!=="verified_against_current_master")
  reasons.push(e.brand_reason||"Match the exact video mark to the current approved brand master.");
 if(e.rights_check!=="cleared_with_independent_evidence")
  reasons.push(e.rights_reason||"Verify image, music and logo rights for this exact video.");
 // Producer/platform preview work stays upstream or at actual publisher execution.
 // Do not hold the owner's one-click review for a second native-platform inspection.
 return reasons;
};
const releaseCleared=(e:any,b:B)=>Boolean(e&&e.source_sha256===b.source_sha256&&
 e.brand_check==="verified_against_current_master"&&
 e.rights_check==="cleared_with_independent_evidence"&&
 typeof e.source_document==="string"&&e.source_document.length>8&&
 typeof e.source_qa==="string"&&e.source_qa.length>8&&
 typeof e.content_check==="string"&&e.content_check.length>10&&
 typeof e.caption_check==="string"&&e.caption_check.length>10);
const ownerOnly=(request:Request,env:E)=>new URL(request.url).hostname.toLowerCase()==="energywithmark.com.au"?
 requireOwner(request,env):Promise.resolve(null);
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await ownerOnly(request,env))return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({error:"Private video storage is unavailable."},503);
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,VIDEO_RELEASE_EVIDENCE,getStudioVisualHold}=policy;
  const candidates=current(RECENT_HELD_STUDIO_CANDIDATES);
  const transferred=await verifiedVideoTransfers(env);
  const items=await Promise.all((STUDIO_PLATFORM_CAPTION_BUNDLES as B[]).map(async b=>{
   const hosted=await mediaReady(env.EWM_MEDIA!,b,candidates.get(b.source_id),getStudioVisualHold);
   const copy_bundle_sha256=await digest(b);
   const review=hosted?await readStatus(env.EWM_MEDIA!,b,copy_bundle_sha256):
    {state:"waiting_for_video",feedback:"",decided_at:"",basis:"not_recorded"};
   const evidence=(VIDEO_RELEASE_EVIDENCE as any[]).find(x=>x.source_id===b.source_id);
   const correction= evidence?.brand_check==="must_correct_logo_before_release";
   const productionPassed=releaseCleared(evidence,b);
   const production_hold_reasons=productionPassed?[]:releaseHoldReasons(evidence,b);
   const receiptKey=b.source_id+"|"+b.source_sha256;
   const receivedAutomatically=transferred.sources.has(receiptKey);
   transferred.unmatched_keys.delete(receiptKey);
   return {source_id:b.source_id,title:b.title,original_video_id:b.original_video_id||null,source_sha256:b.source_sha256,
    auto_transfer_verified:receivedAutomatically,
    auto_transfer_received_at:receivedAutomatically?transferred.sources.get(receiptKey):null,
    copy_bundle_sha256,posts:b.posts,illustration_notice:b.illustration_notice,
    hosted,review,needs_correction:correction,
    status:correction?"needs_logo_correction":review.state==="approved"?"approved":
     review.state==="changes_requested"?"changes_requested":
     !hosted?"waiting_for_video":productionPassed?review.state:"held_for_production_checks",
    owner_action_available:hosted&&productionPassed&&!correction&&review.state==="needs_review",
    production_preflight_complete:productionPassed,production_hold_reasons,
    content_check_status:evidence?.content_check||null,
    caption_check_status:evidence?.caption_check||null,
    private_preview_url:hosted?new URL("/api/crm/media-preview/"+b.source_sha256+".mp4",request.url).href:null,
    technical_check_status:correction?"producer_correction_required":
      productionPassed?"ready_before_owner_approval":"producer_preflight_incomplete",
    published:false,scheduled:false,
    // Under the 1 Nov owner instruction, existing exact approvals carry forward
    // without another owner click once production evidence has been verified.
    publishing_authorized:review.state==="approved"&&productionPassed,
    publication_authority_basis:review.state==="approved"?
     "saved_owner_decision_and_current_one_click_owner_policy":null};
  }));
  return json({items,approved:items.filter(x=>x.status==="approved").length,
   needs_owner_review:items.filter(x=>x.owner_action_available).length,
   needs_producer_work:items.filter(x=>x.needs_correction).length,
   transfer_check_status:transferred.state,
   verified_transfers_linked_to_posts:items.filter(x=>x.auto_transfer_verified).length,
   unmatched_verified_video_receipts:transferred.state==="available"?transferred.unmatched_keys.size:null,
   scope:"video_and_four_captions_only",rights_clearance:false,scheduling_authorized:false,publishing_authorized:false});
 }catch{return json({error:"Could not check the current finished posts. Nothing was changed."},503);}
};
async function boundedInput(request:Request){
 if(Number(request.headers.get("content-length")||0)>1400||!request.body)throw Error("Invalid review request.");
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
  if(size>1400){await reader.cancel();throw Error("The note is too long.");}chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid review request.");
 return value;
}
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const owner=await ownerOnly(request,env);if(!owner)return json({error:"Owner sign-in required."},401);
 if(new URL(request.url).origin!==request.headers.get("origin"))return json({error:"Review the post from your signed-in business system."},403);
 if(!/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("content-type")||""))return json({error:"Invalid content type."},415);
 if(!env.EWM_MEDIA)return json({error:"Private video storage unavailable."},503);
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,VIDEO_RELEASE_EVIDENCE,getStudioVisualHold}=policy;
  const input=await boundedInput(request),b=(STUDIO_PLATFORM_CAPTION_BUNDLES as B[]).find(x=>x.source_id===String(input.source_id||""));
  if(!b)return json({error:"This finished post was not found."},404);
  const expected=await digest(b),given=String(input.copy_bundle_sha256||"").toLowerCase();
  if(!hex.test(given)||given!==expected)return json({error:"The post has changed. Refresh to review the latest exact version."},409);
  const decision=String(input.decision||""),feedback=String(input.feedback||"").trim();
  if(!["owner_approved","changes_requested"].includes(decision)||feedback.length>800||
    (decision==="changes_requested"&&feedback.length<5))
   return json({error:"Choose Approve or describe the changes you need."},400);
  if(!await mediaReady(env.EWM_MEDIA,b,current(RECENT_HELD_STUDIO_CANDIDATES).get(b.source_id),getStudioVisualHold))
   return json({error:"The finished video is missing or has changed."},409);
  const evidence=(VIDEO_RELEASE_EVIDENCE as any[]).find(x=>x.source_id===b.source_id);
  if(decision==="owner_approved"&&!releaseCleared(evidence,b))
   return json({error:"This video must pass the producer's logo and original-media rights checks before it is offered for one-click publishing approval. Your approval is not needed for those checks."},409);
  const old=await readStatus(env.EWM_MEDIA,b,expected);
  if(old.state==="approved"&&decision==="owner_approved")
   return json({ok:true,already_approved:true,status:"approved",
    publishing_authorized:releaseCleared(evidence,b),
    next_step:"manager_scheduling_no_further_owner_approval"});
  if(old.state==="changes_requested"&&decision==="owner_approved")
   return json({error:"Requested changes need a new verified video or caption version before approval."},409);
  const record={schema:"ewm-owner-one-click-review-v1",source_id:b.source_id,source_sha256:b.source_sha256,
   copy_bundle_sha256:expected,decision,feedback,decided_by:owner.email,
   decided_at:new Date().toISOString(),approved_scope:decision==="owner_approved"?
    "exact_video_four_captions_and_ai_managed_platform_publication":
    "changes_requested_only",
   // These are derived from producer evidence before a button is shown; the
   // owner click is NEVER itself treated as proof of third-party rights.
   rights_clearance:decision==="owner_approved"&&releaseCleared(evidence,b),
   brand_clearance:decision==="owner_approved"&&releaseCleared(evidence,b),
   publication_authorized:decision==="owner_approved",
   automatic_scheduling_authorized:decision==="owner_approved"};
  const body=JSON.stringify(record);
  const audit="studio/owner-one-click/history/"+b.source_sha256+"/"+crypto.randomUUID()+".json";
  const written=await env.EWM_MEDIA.put(audit,body,{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  if(!written)throw Error("Cannot confirm decision history.");
  const latest=await env.EWM_MEDIA.put(combinedKey(b.source_sha256),body,
   {httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
  if(!latest)throw Error("Cannot confirm decision save.");
  const saved=await read(env.EWM_MEDIA,combinedKey(b.source_sha256));
  if(saved?.decision!==decision||saved?.copy_bundle_sha256!==expected)
   throw Error("Decision could not be confirmed after saving.");
  return json({ok:true,status:decision==="owner_approved"?"approved":"changes_requested",
   publishing_authorized:decision==="owner_approved",
   scheduling_authorized:decision==="owner_approved",
   provider_execution:"awaiting_connected_publisher",
   scheduled:false,rights_clearance:decision==="owner_approved"&&releaseCleared(evidence,b)});
 }catch(error){return json({error:error instanceof Error?error.message:"The decision could not be saved. Nothing was published."},400);}
};

