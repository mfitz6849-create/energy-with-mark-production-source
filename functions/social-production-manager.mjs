// Central, bounded Production-to-Publishing triage. Pure policy; NEVER grants
// content approval, rights, public-media release or external provider actions.
import {screenRecentStudioCandidates} from "./studio-candidate-version-policy.mjs";
import {validateStudioLibraryItem} from "./studio-library-intake.mjs";
import {verifiedDatabaseRow} from "./social-receipt-reconciliation.mjs";
const HEX=/^[a-f0-9]{64}$/i;
const safe=(v,max=240)=>String(v??"").slice(0,max);
const row=(id,source_id,kind,title,stage,priority,next_action,blockers,sha256="",detail="")=>({
 id,source_id,kind,title,stage,priority,next_action,
 blockers:Array.isArray(blockers)?blockers.slice(0,8).map(x=>safe(x,220)):[],
 sha256:HEX.test(sha256)?sha256.toLowerCase():"",
 detail:safe(detail,280),approval_needed:stage==="owner_content_review"||
  stage==="owner_schedule_review",publishing_authorized:false
});
// Use the same verified-provider predicate as the canonical CRM receipt reader.
export function collectVerifiedBatchItems(batchId,items,providerRows){
 const ids=new Set((items||[]).map(x=>String(x?.item_id||"")).filter(Boolean));
 const reported=new Set(),published=new Set();
 for(const r of providerRows||[]){
  if(String(r?.batch_id||"")!==String(batchId)||!ids.has(String(r?.item_id||""))||!verifiedDatabaseRow(r))continue;
  const itemId=String(r.item_id);
  reported.add(itemId);
  if(r.reported_state==="published")published.add(itemId);
 }
 return {reported,published};
}
export function planSocialProductionQueue({catalogue=[],receipts=[],videoDecisions=[],batches=[],releaseEvidence=[]}={}){
 if(!Array.isArray(catalogue)||catalogue.length>200||
  !Array.isArray(receipts)||receipts.length>300||
  !Array.isArray(videoDecisions)||videoDecisions.length>50||
  !Array.isArray(batches)||batches.length>50)throw Error("Production triage must remain bounded.");
 const sources=screenRecentStudioCandidates(catalogue)
  .filter(x=>x.eligible_for_owner_intake&&validateStudioLibraryItem(x).ok);
 // A registered finished package supersedes the underlying catalogue and
 // transport reminders. Preserve old files in history, but do not tell the
 // producer to remake work already awaiting or past owner approval.
 const completedMedia=new Set();
 for(const batch of batches){
  if(!["pending_owner_approval","approved_pending_handoff","handoff_pending","reported_unverified"].includes(batch?.status))continue;
  const items=batch?.manifest?.items;
  if(!Array.isArray(items))continue;
  for(const item of items){
   const h=String(item?.asset_sha256||"").toLowerCase();
   if(HEX.test(h))completedMedia.add(h);
  }
 }
 const receiptByKey=new Map();
 for(const receipt of receipts){
  if(!receipt||receipt.state!=="verified_private"||
    !["social_video","social_artwork"].includes(receipt.kind)||
    !HEX.test(String(receipt.sha256||"")))continue;
  const k=receipt.kind+"|"+receipt.source_id+"|"+String(receipt.sha256).toLowerCase();
  receiptByKey.set(k,receipt);
 }
 const decisions=new Map(videoDecisions.map(v=>[v.source_id+"|"+v.sha256,v]));
 const evidence=new Map(releaseEvidence.map(v=>[v.source_id,v]));
 const items=[],known=new Set(),completedBatchIds=[];
 for(const x of sources){
  const kind=x.kind==="video"?"social_video":"social_artwork";
  const hash=x.source_sha256.toLowerCase();
  const key=kind+"|"+x.source_id+"|"+hash;
  if(completedMedia.has(hash))continue; // final package is already in a real batch
  const hasReceipt=receiptByKey.has(key);
  const d=decisions.get(x.source_id+"|"+hash);
  const e=evidence.get(x.source_id);
  let stage,priority,action,blockers=[];
  if(!hasReceipt){
   stage="original_not_received";priority=4;action="Transfer the exact finished original to private storage";
   blockers=["Exact original is not confirmed in the business media store."];
  }else if(kind==="social_artwork"){
   stage="post_package_needed";priority=2;action="Finish image captions, rights, logo checks and proposed times";
   blockers=["A verified original image is not a complete platform-ready post.",
    "Prepare one exact sourced package, with brand/rights evidence and Melbourne publishing times."];
  }else if(e?.brand_check==="must_correct_logo_before_release"){
   stage="producer_correction";priority=1;action="Correct the logo and render a new exact video";
   blockers=["The previous logo is not an approved production logo.",
    "The corrected media will need new source evidence and its own content approval."];
  }else if(d?.video_approved&&d?.captions_approved){
   stage="approved_release_checks";priority=0;action="Finish logo and rights evidence and prepare approved video's publishing order";
   blockers=[];
   if(!e||e.brand_check!=="verified_against_current_master")
    blockers.push("Compare the exact final video logo against the approved master.");
   if(!e||e.rights_check!=="cleared_with_independent_evidence")
    blockers.push("Independently verify original image, music and logo usage rights.");
   blockers.push("Prepare verified public media, destination accounts and future posting times.");
   // Existing approval is preserved; publishing permission still needs a work order.
  }else{
   const ready=e?.source_sha256===hash&&e?.brand_check==="verified_against_current_master"&&
    e?.rights_check==="cleared_with_independent_evidence"&&
    e?.platform_overlay_check==="verified_native_ui_preview";
   stage=ready?"owner_content_review":"producer_preflight";priority=ready?3:1;
   action=ready?"Show complete video and captions for one owner decision":
    "Complete exact-file rights, brand and platform checks before owner review";
   blockers=[];
   if(e?.brand_check!=="verified_against_current_master")blockers.push("Compare the rendered logo against the current approved master.");
   if(e?.rights_check!=="cleared_with_independent_evidence")blockers.push(e?.rights_reason||"Recover source rights or replace the asset and render a new version.");
   if(e?.platform_overlay_check!=="verified_native_ui_preview")blockers.push("Record actual platform previews; a failed upload is not a visual defect.");
  }
  const item=row("source:"+x.source_id+"|"+hash,x.source_id,kind,x.title,
   stage,priority,action,blockers,hash,"existing source identity; no automatic external publishing");
  item.original_confirmed=hasReceipt;item.content_approved=Boolean(d?.video_approved&&d?.captions_approved);
  items.push(item);known.add(key);
 }
 for(const receipt of receipts){
  if(!receipt||receipt.state!=="verified_private"||
   !["social_video","social_artwork"].includes(receipt.kind)||
   !HEX.test(String(receipt.sha256||"")))continue;
  const hash=String(receipt.sha256).toLowerCase();
  if(completedMedia.has(hash))continue;
  const k=receipt.kind+"|"+receipt.source_id+"|"+hash;
  if(known.has(k))continue;
  items.push(row("unmatched:"+receipt.kind+"|"+hash,safe(receipt.source_id,80),receipt.kind,
   safe(receipt.filename,140),"source_reconciliation_needed",2,
   "Reconcile received original with current verified Studio source evidence",
   ["This exact received file is not matched to a current trusted Studio source. No rights or approval can be inferred."],hash));
 }
 for(const receipt of receipts){
  if(!receipt||receipt.kind!=="social_post_package"||receipt.state!=="held"||
   receipt.reason==="finished_post_registered_for_owner_review")continue;
  items.push(row("package:"+safe(receipt.transfer_id,80),"", "social_post_package",
   safe(receipt.filename,140),"package_validation_needed",1,
   "Check held complete-post package against real media, rights and caption evidence",
   ["A private JSON receipt is not an approved post.",
    "Validate the original asset, brand evidence, source claims, destination and proposed date before creating a review."],safe(receipt.sha256,64)));
 }
 for(const batch of batches){
  if(!batch?.id)continue;
  const total=Array.isArray(batch?.manifest?.items)?batch.manifest.items.length:0;
  const reported=Math.min(total,Math.max(0,Number(batch.reported_count)||0));
  const candidatePublished=batch.verified_published_count;
  const published=Number.isSafeInteger(candidatePublished)&&candidatePublished>=0&&candidatePublished<=reported?candidatePublished:0;
  const first=batch.manifest?.items?.[0]||{};
  // Preserve immutable approval and history; do not create new scheduling work.
  if(["approved_pending_handoff","handoff_pending","reported_unverified"].includes(batch.status)&&total>0&&published===total){
   completedBatchIds.push("batch:"+safe(batch.id,100));
   continue;
  }
  if(batch.status==="held"){
   if(typeof batch.owner_feedback==="string"&&batch.owner_feedback.trim().length>=10)
    items.push(row("batch:"+safe(batch.id,100),safe(first.studio_source_id,80),
     first.media_type==="video"?"social_video":"social_artwork",
     safe(first.concept||first.title||"Owner changes requested",180),
     "producer_correction_requested",0,"Fix the exact owner-requested changes and deliver a new revision",
     [safe(batch.owner_feedback,220)],safe(first.asset_sha256,64),
     "Owner correction is saved privately; no previous approval is transferable to a new revision."));
   continue;
  }
  const stage=batch.status==="pending_owner_approval"?"owner_schedule_review":
   batch.status==="reported_unverified"?"provider_readback_pending":
   batch.status==="approved_pending_handoff"||batch.status==="handoff_pending"?(total>0&&reported===total?
      "provider_readback_pending":reported>0?"scheduling_partially_reported":"scheduling_pending"):null;
  if(!stage)continue;
  const priority=stage==="scheduling_pending"?0:stage==="scheduling_partially_reported"?1:
   stage==="owner_schedule_review"?2:3;
  const action=stage==="scheduling_pending"?"Schedule each approved destination once and return a genuine provider receipt":
   stage==="scheduling_partially_reported"?"Only schedule destinations not already reported; check earlier receipts first":
   stage==="owner_schedule_review"?"Show complete exact post and time for one owner decision":
   "Verify the existing scheduled or published records with the independent provider";
  items.push(row("batch:"+safe(batch.id,100),safe(first.studio_source_id,80),"post_batch",
   safe(first.concept||"Publishing batch "+batch.id,150),stage,priority,action,
   stage==="owner_schedule_review"?["Owner must approve the exact current media and captions."]:
   stage==="scheduling_pending"?["Approval exists but no provider schedule is recorded for this batch."]:
   ["Work receipts are provisional until independent provider readback; never duplicate already reported slots."],
   safe(first.asset_sha256,64),
   reported+" of "+total+" item(s) have recorded scheduling or publication evidence; "+published+" independently confirmed published."));
 }
 items.sort((a,b)=>a.priority-b.priority||a.stage.localeCompare(b.stage)||a.id.localeCompare(b.id));
 return {items,completed_batch_ids:completedBatchIds,summary:{
  verified_published_batches:completedBatchIds.length,
  tracked:items.length,approved_video_release_work:items.filter(x=>x.stage==="approved_release_checks").length,
  missing_originals:items.filter(x=>x.stage==="original_not_received").length,
  image_packages_to_finish:items.filter(x=>x.stage==="post_package_needed").length,
  packages_to_check:items.filter(x=>x.stage==="package_validation_needed").length,
  owner_decisions:items.filter(x=>x.approval_needed).length,
  scheduling_tasks:items.filter(x=>x.stage==="scheduling_pending").length,
  posts_published_by_manager:0,owner_approvals_granted_by_manager:0
 }};
}
