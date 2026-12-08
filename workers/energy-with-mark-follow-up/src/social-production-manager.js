import {loadPrivateStudioPolicy} from "../../../functions/private-studio-catalogues.mjs";
// Scheduled, read-only evidence reconciliation + bounded persistent Production
// work queue. It never creates public media, owner approvals or provider posts.
import {planSocialProductionQueue,collectVerifiedBatchItems} from "../../../functions/social-production-manager.mjs";
import {verifyPrivateMedia} from "../../../functions/private-media-verification.mjs";
import {sha256} from "../../../functions/social-content-policy.mjs";
const HEX=/^[a-f0-9]{64}$/i;
const query=async(bucket,key)=>{
 if(!bucket)return null;
 const h=await bucket.head(key);if(!h||h.size<2||h.size>4500)return null;
 const o=await bucket.get(key);if(!o)return null;
 try{return JSON.parse(await o.text())}catch{return null}
};
async function videoDecisionProof(env,STUDIO_PLATFORM_CAPTION_BUNDLES){
 if(!env.EWM_MEDIA)return [];
 const records=[];
 for(const b of STUDIO_PLATFORM_CAPTION_BUNDLES.slice(0,12)){
  if(!HEX.test(b.source_sha256))continue;
  const digest=b.source_sha256;
  const key="studio/"+digest+".mp4";
  const original=await env.EWM_MEDIA.head(key);
  if(!original||original.customMetadata?.sha256!==digest||
   original.customMetadata?.source_id!==b.source_id||
   original.customMetadata?.source_kind!=="verified_studio_video")continue;
  const [combined,video,caption]=await Promise.all([
   query(env.EWM_MEDIA,"studio/owner-one-click/latest/"+digest+".json"),
   query(env.EWM_MEDIA,"studio/video-owner-review/latest/"+digest+".json"),
   query(env.EWM_MEDIA,"studio/platform-copy-review/latest/"+digest+".json")
  ]);
  const same=v=>v?.source_id===b.source_id&&v?.source_sha256===digest;
  const checksum=await sha256(JSON.stringify({schema:"ewm-platform-copy-bundle-v1",
   source_id:b.source_id,source_sha256:digest,posts:b.posts}));
  const combinedApproved=same(combined)&&combined.decision==="owner_approved"&&
   combined.copy_bundle_sha256===checksum;
  const videoApproved=combinedApproved||(same(video)&&video.decision==="content_approved");
  const captionsApproved=combinedApproved||(videoApproved&&same(caption)&&
   caption.decision==="copy_approved"&&caption.copy_bundle_sha256===checksum);
  records.push({source_id:b.source_id,sha256:digest,
   video_approved:videoApproved,captions_approved:captionsApproved});
 }
 return records;
}
// Reconcile uploads from every existing private intake route, not just mail.
// Three full byte checks per run bound CPU and R2 use. Verified proof records
// are private, hash-specific and never confer content approval or rights.
async function reconcilePrivateUploads(env,receipts,RECENT_HELD_STUDIO_CANDIDATES){
 if(!env.EWM_MEDIA)return receipts;
 const known=new Set(receipts.filter(r=>r.state==="verified_private").map(r=>r.source_id+"|"+r.sha256));
 const result=[...receipts];let checked=0;
 for(const c of RECENT_HELD_STUDIO_CANDIDATES.slice(0,200)){
  const hash=String(c.source_sha256||"").toLowerCase();
  if(!HEX.test(hash)||known.has(c.source_id+"|"+hash))continue;
  const video=c.kind==="video",ext=video?"mp4":/\.png$/i.test(c.asset_member||c.library_path)?"png":/\.jpe?g$/i.test(c.asset_member||c.library_path)?"jpg":null;
  if(!ext)continue;
  const key=video?"studio/"+hash+".mp4":"studio/artwork/"+hash+"."+ext;
  const head=await env.EWM_MEDIA.head(key);
  const kind=video?"verified_studio_video":"verified_studio_artwork";
  const mime=video?"video/mp4":ext==="png"?"image/png":"image/jpeg";
  if(!head||head.size<16||head.size>(video?12:8)*1024*1024||head.customMetadata?.source_id!==c.source_id||head.customMetadata?.sha256!==hash||head.customMetadata?.source_kind!==kind||head.customMetadata?.state!=="held"||head.httpMetadata?.contentType!==mime)continue;
  const proofKey="studio/transfer-proof/"+hash+".json";
  let proof=await query(env.EWM_MEDIA,proofKey);
  if(proof?.source_id!==c.source_id||proof?.sha256!==hash||proof?.size!==head.size||proof?.etag!==head.etag||proof?.key!==key){
   if(checked>=3)continue;checked++;
   if(!await verifyPrivateMedia(env.EWM_MEDIA,key,{sha256:hash,source_id:c.source_id,size:head.size,mime,kind}))continue;
   proof={schema:"ewm-private-transfer-proof-v1",source_id:c.source_id,sha256:hash,size:head.size,key,etag:head.etag||null,verified_at:new Date().toISOString()};
   const saved=await env.EWM_MEDIA.put(proofKey,JSON.stringify(proof),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
   if(!saved)continue;
  }
  result.push({kind:video?"social_video":"social_artwork",source_id:c.source_id,sha256:hash,state:"verified_private",filename:String(c.library_path).split("/").pop()});
 }
 return result.slice(-300);
}
const SCHEMA="CREATE TABLE IF NOT EXISTS ewm_social_production_queue ("+
 "id TEXT PRIMARY KEY,source_id TEXT NOT NULL DEFAULT '',kind TEXT NOT NULL,"+
 "title TEXT NOT NULL,sha256 TEXT NOT NULL DEFAULT '',stage TEXT NOT NULL,"+
 "priority INTEGER NOT NULL,next_action TEXT NOT NULL,blockers_json TEXT NOT NULL,"+
 "detail TEXT NOT NULL DEFAULT '',approval_needed INTEGER NOT NULL DEFAULT 0,"+
 "original_confirmed INTEGER NOT NULL DEFAULT 0,content_approved INTEGER NOT NULL DEFAULT 0,"+
 "active INTEGER NOT NULL DEFAULT 1,first_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,"+
 "last_seen_at TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";
export async function runSocialProductionManager(env,{now=new Date()}={}){
 if(!env?.DB?.prepare)return {status:"database_unavailable",tracked:0};
 if(env.EWM_WORKER_PREVIEW==="isolated"||env.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",tracked:0};
 if(!Number.isFinite(now.getTime()))return {status:"clock_invalid",tracked:0};
 // Fail closed on missing evidence: do not turn source-list absence into
 // false 'everything done' or mark earlier tasks inactive.
 const required=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND "+
  "name IN ('ewm_internal_transfer_receipts','social_batches','social_provider_receipts')").all();
 const tables=new Set((required.results||[]).map(x=>x.name));
 if(!tables.has("ewm_internal_transfer_receipts")||!tables.has("social_batches")||!tables.has("social_provider_receipts"))
  return {status:"source_tables_missing",tracked:0};
 const [incoming,scheduled]=await Promise.all([
  env.DB.prepare("SELECT transfer_id,kind,source_id,filename,sha256,state,reason "+
   "FROM ewm_internal_transfer_receipts WHERE kind IN "+
   "('social_video','social_artwork','social_post_package') "+
   "ORDER BY received_at DESC LIMIT 300").all(),
  env.DB.prepare("SELECT id,status,manifest_json,manifest_sha256 FROM social_batches WHERE status IN "+
   "('pending_owner_approval','approved_pending_handoff','handoff_pending','reported_unverified','held') "+
   "ORDER BY created_at DESC LIMIT 24").all()
 ]);
 if(incoming.success===false||scheduled.success===false)
  return {status:"source_read_failed",tracked:0};
 // Bounded indexed read: only receipts for the selected batches.
 const batchIds=(scheduled.results||[]).map(b=>String(b.id||"")).filter(Boolean);
 const providerResult=batchIds.length?await env.DB.prepare(
  "SELECT batch_id,item_id,provider,provider_post_id,reported_state,evidence_class,verified_at "+
  "FROM social_provider_receipts WHERE batch_id IN ("+batchIds.map(()=>"?").join(",")+") "+
  "AND evidence_class='provider_readback_verified' AND reported_state IN ('scheduled','published') LIMIT 500")
  .bind(...batchIds).all():{success:true,results:[]};
 if(providerResult.success===false||!Array.isArray(providerResult.results)||providerResult.results.length>=500)
  return {status:"provider_receipt_source_unavailable",tracked:0};
 const providerRows=providerResult.results||[];
 const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
 if(!policy)return {status:"protected_catalogue_unavailable",tracked:0};
 const {RECENT_HELD_STUDIO_CANDIDATES,STUDIO_PLATFORM_CAPTION_BUNDLES,VIDEO_RELEASE_EVIDENCE}=policy;
 // Read-only identity-matched receipt reconciliation. This is NOT a provider
 // schedule check. Preserve all reports and never resubmit already reported
 // destinations. Limit R2 lookups to keep the 15-minute Worker inexpensive.
 const reconciled=[];let r2Heads=0,ownerCorrections=0;
 for(const batch of scheduled.results||[]){
  let manifest=null;try{manifest=JSON.parse(batch.manifest_json);}catch{}
  // Invalid evidence must not create replacement scheduling work or retire tasks.
  if(!HEX.test(String(batch.manifest_sha256||""))||
   await sha256(String(batch.manifest_json||""))!==batch.manifest_sha256||
   manifest?.schema!=="ewm-social-batch-v1"||manifest.batch_id!==batch.id||
   !Array.isArray(manifest.items)||manifest.items.length<1||manifest.items.length>10||
   new Set(manifest.items.map(x=>x?.item_id)).size!==manifest.items.length||
   manifest.items.some(x=>!x?.item_id||!HEX.test(String(x.action_key||""))||!HEX.test(String(x.item_sha256||""))))
   return {status:"batch_manifest_integrity_failed",tracked:0};
  const approved=["approved_pending_handoff","handoff_pending","reported_unverified"].includes(batch.status);
  const evidence=collectVerifiedBatchItems(batch.id,manifest.items,approved?providerRows:[]);
  const record={id:batch.id,status:batch.status,manifest,reported_count:0,verified_published_count:0,owner_feedback:null};
  if(manifest?.schema==="ewm-social-batch-v1"&&Array.isArray(manifest.items)){
   if(batch.status==="held"&&ownerCorrections<8&&env.EWM_MEDIA){
    ownerCorrections++;
    try{
     const object=await env.EWM_MEDIA.get("social/owner-change-requests/v1/"+batch.id+".json");
     if(object){const note=await object.json();
      if(note.batch_id===batch.id&&note.manifest_sha256&&
        typeof note.feedback==="string"&&note.feedback.trim().length>=10)
       record.owner_feedback=note.feedback.trim().slice(0,800);
     }
    }catch{/* Preserve held status if feedback storage temporarily unavailable. */}
   }
   if(approved&&env.EWM_MEDIA){
    for(const item of manifest.items.slice(0,10)){
     if(evidence.reported.has(String(item.item_id)))continue;
     if(r2Heads>=40)break;
     if(!HEX.test(String(item?.action_key||"")))continue;
     r2Heads++;
     try{
      const head=await env.EWM_MEDIA.head("social/work-schedule-receipts/v1/"+item.action_key+".json");
      if(head?.customMetadata?.batch_id===batch.id&&
       head.customMetadata?.item_id===item.item_id&&
       ["scheduled","published"].includes(head.customMetadata?.outcome))evidence.reported.add(String(item.item_id));
     }catch{/* A missing receipt is NOT a provider failure or permission to duplicate. */}
    }
   }
  }
  record.reported_count=evidence.reported.size;
  record.verified_published_count=evidence.published.size;
  reconciled.push(record);
 }
 const decisions=await videoDecisionProof(env,STUDIO_PLATFORM_CAPTION_BUNDLES);
 const planned=planSocialProductionQueue({
  catalogue:RECENT_HELD_STUDIO_CANDIDATES,
  receipts:await reconcilePrivateUploads(env,incoming.results||[],RECENT_HELD_STUDIO_CANDIDATES),videoDecisions:decisions,
  batches:reconciled,releaseEvidence:VIDEO_RELEASE_EVIDENCE
 });
 if(!planned.items.length){
  const ids=planned.completed_batch_ids||[];
  if(!ids.length)return {status:"empty_no_change",tracked:0};
  // Retire only proven completed rows when no other work is present.
  await env.DB.prepare(SCHEMA).run();
  const result=await env.DB.prepare("UPDATE ewm_social_production_queue SET active=0,updated_at=CURRENT_TIMESTAMP "+
   "WHERE active=1 AND id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).run();
  if(result.success===false)return {status:"partial_update",tracked:0};
  return {status:"verified_completed_batches_retired",tracked:0,...planned.summary};
 }
 await env.DB.prepare(SCHEMA).run();
 const clock=now.toISOString();
 const statement="INSERT INTO ewm_social_production_queue "+
  "(id,source_id,kind,title,sha256,stage,priority,next_action,blockers_json,detail,"+
  "approval_needed,original_confirmed,content_approved,active,last_seen_at) "+
  "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?) "+
  "ON CONFLICT(id) DO UPDATE SET title=excluded.title,stage=excluded.stage,"+
  "priority=excluded.priority,next_action=excluded.next_action,"+
  "blockers_json=excluded.blockers_json,detail=excluded.detail,"+
  "approval_needed=excluded.approval_needed,original_confirmed=excluded.original_confirmed,"+
  "content_approved=excluded.content_approved,active=1,last_seen_at=excluded.last_seen_at,"+
  "updated_at=CASE WHEN stage<>excluded.stage OR blockers_json<>excluded.blockers_json "+
  "THEN CURRENT_TIMESTAMP ELSE updated_at END";
 let written=0;
 for(let i=0;i<planned.items.length;i+=20){
  const statements=planned.items.slice(i,i+20).map(item=>env.DB.prepare(statement).bind(
   item.id,item.source_id,item.kind,item.title,item.sha256,item.stage,item.priority,
   item.next_action,JSON.stringify(item.blockers),item.detail,Number(item.approval_needed),
   Number(item.original_confirmed||false),Number(item.content_approved||false),clock));
  const result=await env.DB.batch(statements);
  if(result.some(x=>x.success===false))return {status:"partial_update",tracked:written};
  written+=statements.length;
 }
 // Preserve old history while keeping only current sources active.
 await env.DB.prepare("UPDATE ewm_social_production_queue SET active=0,updated_at=CURRENT_TIMESTAMP "+
  "WHERE active=1 AND last_seen_at<>?").bind(clock).run();
 return {status:"production_queue_refreshed",tracked:written,
  ...planned.summary,sent:0,scheduled:0,published:0,
  rights_cleared:0,owner_approval_recorded:0,
  evidence_basis:"current_private_receipts_source_catalog_and_immutable_saved_decisions"};
}
