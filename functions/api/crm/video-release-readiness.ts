import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Read-only owner release readiness for private Studio videos and matching captions.
// This is not a rights clearance, approval, public-media release or publishing endpoint.
import {requireOwner,type Env} from "../../_auth";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";
import {sha256} from "../../social-content-policy.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const json=(value:unknown,status=200)=>Response.json(value,{
 status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}
});
const shaPattern=/^[a-f0-9]{64}$/;
async function readDecision(bucket:R2Bucket,key:string,maxBytes=4000){
 const head=await bucket.head(key);
 if(!head||head.size<2||head.size>maxBytes)return null;
 const object=await bucket.get(key);
 if(!object)return null;
 try{
  const data=JSON.parse(await object.text());
  if(!data||typeof data!=="object"||Array.isArray(data))return null;
  return data;
 }catch{return null;}
}
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 const url=new URL(request.url);
 const owner=url.hostname.toLowerCase()==="energywithmark.com.au"?await requireOwner(request,env):null;
 if(!owner)return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({configured:false,items:[],error:"Private Studio storage is not connected."},503);
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return json({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,VIDEO_RELEASE_EVIDENCE,getStudioVisualHold}=policy;
  const current=new Map(screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
   .filter((x:any)=>x.kind==="video"&&x.eligible_for_owner_intake===true)
   .map((x:any)=>[String(x.source_id),x]));
  const items=await Promise.all(VIDEO_RELEASE_EVIDENCE.map(async (e:any)=>{
   const captions=(STUDIO_PLATFORM_CAPTION_BUNDLES as any[]).find(x=>x.source_id===e.source_id);
   const candidate:any=current.get(e.source_id);
   const digest=String(captions?.source_sha256||"");
   const proof=shaPattern.test(digest)?await env.EWM_MEDIA!.head("studio/"+digest+".mp4"):null;
   const hosted=Boolean(proof&&proof.size>0&&proof.size<=12*1024*1024&&
    proof.customMetadata?.sha256===digest&&proof.customMetadata?.source_id===e.source_id&&
    proof.customMetadata?.source_kind==="verified_studio_video"&&
    candidate?.source_sha256===digest&&!getStudioVisualHold(digest,e.source_id));
   const video=hosted?await readDecision(env.EWM_MEDIA!,"studio/video-owner-review/latest/"+digest+".json"):null;
   const combined=hosted?await readDecision(env.EWM_MEDIA!,"studio/owner-one-click/latest/"+digest+".json"):null;
   const legacyVideo=Boolean(video?.source_id===e.source_id&&video?.source_sha256===digest&&video?.decision==="content_approved");
   const combinedVideo=Boolean(combined?.source_id===e.source_id&&combined?.source_sha256===digest&&combined?.decision==="owner_approved");
   const video_approved=legacyVideo||combinedVideo;
   const captionDigest=captions?await sha256(JSON.stringify({
    schema:"ewm-platform-copy-bundle-v1",source_id:e.source_id,
    source_sha256:digest,posts:captions.posts
   })):"";
   const reviewed=hosted?await readDecision(env.EWM_MEDIA!,"studio/platform-copy-review/latest/"+digest+".json"):null;
   const captions_approved=Boolean(video_approved&&(
    (reviewed?.source_id===e.source_id&&reviewed?.source_sha256===digest&&
     reviewed?.copy_bundle_sha256===captionDigest&&reviewed?.decision==="copy_approved")||
    (combinedVideo&&combined?.copy_bundle_sha256===captionDigest)));
   const oneOwnerDecisionComplete=Boolean(combinedVideo&&captions_approved&&
    combined?.copy_bundle_sha256===captionDigest);
   const priorChangeRequest=video?.decision==="changes_requested"||reviewed?.decision==="changes_requested"||combined?.decision==="changes_requested";
   const blockers=[];
   if(!hosted)blockers.push("The exact current MP4 is not verified in private storage.");
   if(!video_approved)blockers.push("Exact video content approval has not been verified.");
   if(!captions_approved)blockers.push("The four exact platform captions have not been verified as approved.");
   if(e.brand_check==="must_correct_logo_before_release")blockers.push("Replace the earlier EW/orbit concept logo and reapprove a newly rendered version.");
   else if(e.brand_check!=="verified_against_current_master")
    blockers.push("Match the closing EWM monogram to the approved website logo master.");
   if(e.rights_check!=="cleared_with_independent_evidence")
    blockers.push(e.rights_reason||"Confirm source-image, music and logo usage rights against the preserved original production materials.");
   const overlayReady=!e.platform_overlay_check||e.platform_overlay_check==="verified_native_ui_preview";
   if(e.platform_overlay_check&&!overlayReady)
    blockers.push(e.platform_overlay_reason||"Verify the native platform overlay-safe area for this exact video.");
   const releaseEvidenceReady=e.brand_check==="verified_against_current_master"&&
    e.rights_check==="cleared_with_independent_evidence"&&overlayReady;
   if(!releaseEvidenceReady)blockers.push("Public-compatible video can only be made available after source QA and rights evidence are complete.");
   if(video_approved&&captions_approved&&releaseEvidenceReady)
    blockers.push("Choose an available Metricool or approved Chrome posting slot and verify the provider receipt; no extra content approval required.");
   return {
    source_id:e.source_id,title:e.title,original_video_id:captions?.original_video_id||null,source_sha256:digest,hosted,
    video_approved,captions_approved,one_owner_decision_complete:oneOwnerDecisionComplete,
    brand_check:e.brand_check,brand_reason:e.brand_reason,
    rights_check:e.rights_check,rights_reason:e.rights_reason,
    original_provenance_file:e.source_document,qa_file:e.source_qa,
    claim_check:e.claim_check,fact_sources:e.fact_sources,
    recommended_action:e.recommended_action,blockers,
    release_ready:hosted&&video_approved&&captions_approved&&releaseEvidenceReady,
    owner_action_available:hosted&&releaseEvidenceReady&&!oneOwnerDecisionComplete&&!video_approved&&!captions_approved&&!priorChangeRequest,
    platform_post_ready:hosted&&video_approved&&captions_approved&&releaseEvidenceReady,
    scheduled:false,published:false
   };
  }));
  return json({configured:true,stage:"final_release_preflight",as_of_utc:new Date().toISOString(),
   count:items.length,verified_private_videos:items.filter(x=>x.hosted).length,
   verified_video_approvals:items.filter(x=>x.video_approved).length,
   verified_four_caption_approvals:items.filter(x=>x.captions_approved).length,
   owner_decisions_complete:items.filter(x=>x.one_owner_decision_complete).length,
   held_for_release_checks:items.filter(x=>!x.release_ready).length,
   brand_corrections_required:items.filter(x=>x.brand_check==="must_correct_logo_before_release").length,
   public_ready:items.filter(x=>x.release_ready).length,scheduled_by_this_workflow:0,published_by_this_workflow:0,
   notice:"Read-only technical and evidence review. No owner sign-off here grants public rights, creates posts or schedules content.",items});
 }catch{return json({error:"Release readiness could not be verified. All posts remain held."},503);}
};

