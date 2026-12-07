import {loadPrivateStudioPolicy} from "../../../functions/private-studio-catalogues.mjs";
// Turn a finished, upstream-checked image package already received through the
// internal Lark transfer into ONE pending owner decision. No second content
// approval, no automatic publication, and no new subscriptions or providers.
import {screenRecentStudioCandidates} from "../../../functions/studio-candidate-version-policy.mjs";
import {validateStudioLibraryItem} from "../../../functions/studio-library-intake.mjs";
import {validateCompleteImagePostPackage} from "../../../functions/studio-complete-image-post.mjs";
import {validateFinishedPostTransfer} from "../../../functions/studio-finished-post-handoff.mjs";
import {verifySocialPostMedia} from "../../../functions/studio-social-media-bridge.mjs";
import {createImmutableManifest,sha256,evaluateSocialWorkOrderFreshness} from "../../../functions/social-content-policy.mjs";

const BOUNDED=8;
const asId=(hash,suffix)=>{
 const raw=hash.slice(0,32),s=raw.slice(0,24)+String(suffix).padStart(8,"0");
 return s.slice(0,8)+"-"+s.slice(8,12)+"-4"+s.slice(13,16)+"-a"+s.slice(17,20)+"-"+s.slice(20,32);
};
const sourceCandidates=(RECENT_HELD_STUDIO_CANDIDATES)=>screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
 .filter(c=>c.kind==="static_artwork"&&c.eligible_for_owner_intake===true&&validateStudioLibraryItem(c).ok);
const safeJson=x=>JSON.stringify(x??[]);
async function prepareOne(env,packageInput){
 const artwork=packageInput?.artwork||{};
 const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
 if(!policy)return {status:"source_not_matched",reason:"protected_catalogue_unavailable"};
 const candidates=sourceCandidates(policy.RECENT_HELD_STUDIO_CANDIDATES);
 const matching=candidates.filter(c=>c.source_id===artwork.source_id&&
   c.source_sha256===String(artwork.sha256||"").toLowerCase());
 if(matching.length!==1||candidates.filter(c=>c.source_sha256===matching[0].source_sha256).length!==1)
  return {status:"source_not_matched"};
 const candidate=matching[0];
 const format=/\.(?:jpe?g)$/i.test(candidate.asset_member||candidate.library_path)?"jpg":"png";
 const obj=await env.EWM_MEDIA.head("studio/artwork/"+candidate.source_sha256+"."+format);
 const hosted=Boolean(obj&&obj.size>=24&&obj.size<=8*1024*1024&&
   obj.customMetadata?.sha256===candidate.source_sha256&&obj.customMetadata?.source_id===candidate.source_id&&
   obj.customMetadata?.source_kind==="verified_studio_artwork"&&obj.customMetadata?.state==="held"&&
   obj.httpMetadata?.contentType===(format==="png"?"image/png":"image/jpeg"));
 const source={source_id:candidate.source_id,sha256:candidate.source_sha256,format,hosted,ambiguous_hash:false};
 const checked=validateCompleteImagePostPackage(packageInput,source);
 if(!checked.ok)return {status:hosted?"upstream_package_invalid":"original_media_not_received"};
 // Verify only received bytes and identity; upstream ChatGPT already checked
 // claims, graphics, captions, rights, brand and platform format.
 const proof=await verifySocialPostMedia(env,checked.canonical_url,source.sha256,"image");
 const identity=await sha256(JSON.stringify({
   schema:packageInput.schema,creative:checked.creative,artwork:checked.artwork,variants:checked.variants
 }));
 const creativeId=asId(identity,1),batchId=asId(identity,2);
 const existing=await env.DB.prepare("SELECT id,status FROM social_batches WHERE id=?").bind(batchId).first();
 if(existing)return {status:"already_registered",batch_id:batchId};
 const versions=[];
 for(const v of checked.variants){
  const variantId=asId(identity,versions.length+3);
  const textHash=await sha256(JSON.stringify({platform:v.platform,title:v.title,body:v.body,hashtags:v.hashtags??[],cta_url:v.cta_url}));
  const quality={
    current_source_evidence_attached:true,source_claim_accuracy:"upstream_producer_checked",
    caveat_review:"upstream_producer_checked",cta_uses_approved_host:true,rights_evidence_recorded:true,
    asset_bytes_verified:true,asset_content_type:proof.content_type,asset_size_bytes:proof.size_bytes,
    asset_sha256:proof.verified_sha256,platform_format_review:"upstream_producer_checked",
    human_final_review_required:true,studio_source_id:checked.artwork.source_id,
    brand_review:checked.artwork.brand_review
  };
  const snapshot={
    item_id:variantId,creative_id:creativeId,revision:1,platform:v.platform,
    account_label:v.account_label,account_id:v.account_id,youtube_made_for_kids:null,
    concept:checked.creative.concept,audience:checked.creative.audience,
    objective:checked.creative.objective,title:v.title,body:v.body,hashtags:v.hashtags??[],
    cta_url:v.cta_url,media_type:"image",asset_url:v.asset_url,asset_sha256:v.asset_sha256,
    rights_basis:v.rights_basis,rights_evidence:v.rights_evidence,alt_text:v.alt_text,
    publish_at:v.publish_at,text_sha256:textHash,research:checked.creative.research,
    caveats:checked.creative.caveats,
    meta_external_link:v.meta_external_link===true,
    facebook_link_campaign:v.facebook_link_campaign||null
  };
  versions.push({id:variantId,value:v,textHash,quality,snapshot,itemHash:await sha256(JSON.stringify(snapshot))});
 }
 const batchItems=versions.map(v=>({...v.snapshot,item_sha256:v.itemHash}));
 const manifest=await createImmutableManifest(batchItems,batchId);
 if(!manifest.ok)return {status:"manifest_invalid"};
 // Publication timing is a scheduling check, not a second creative check.
 // Already prepared items remain visible to the owner even when times pass.
 const text=JSON.stringify(manifest.manifest);
 const writes=[env.DB.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) VALUES (?,1,?,?,?,?,?,?, 'ready',?)")
  .bind(creativeId,checked.creative.concept,checked.creative.audience,checked.creative.objective,checked.creative.cta_url,
   safeJson(checked.creative.research),safeJson(checked.creative.caveats),"system:finished-social-intake")];
 for(const v of versions){
  const x=v.value;
  writes.push(env.DB.prepare("INSERT INTO social_variants (id,creative_id,revision,platform,account_label,account_id,youtube_made_for_kids,title,body,hashtags_json,cta_url,media_type,asset_url,asset_sha256,rights_basis,rights_evidence,alt_text,publish_at,text_sha256,quality_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(v.id,creativeId,1,x.platform,x.account_label,x.account_id,null,x.title,x.body,
    safeJson(x.hashtags??[]),x.cta_url,"image",x.asset_url,x.asset_sha256,x.rights_basis,
    x.rights_evidence,x.alt_text,x.publish_at,v.textHash,JSON.stringify(v.quality)));
 }
 writes.push(env.DB.prepare("INSERT INTO social_batches (id,status,manifest_json,manifest_sha256,created_by) VALUES (?,'pending_owner_approval',?,?,?)")
  .bind(batchId,text,manifest.manifest_sha256,"system:finished-social-intake"));
 for(const item of batchItems)writes.push(env.DB.prepare("INSERT INTO social_batch_items (batch_id,item_id,creative_id,revision,platform,item_json,item_sha256) VALUES (?,?,?,?,?,?,?)")
  .bind(batchId,item.item_id,item.creative_id,item.revision,item.platform,JSON.stringify(item),item.item_sha256));
 try {await env.DB.batch(writes);}
 catch(error){
  // The same completed package may be processed by an owner action concurrently.
  if(await env.DB.prepare("SELECT id FROM social_batches WHERE id=?").bind(batchId).first())
   return {status:"already_registered",batch_id:batchId};
  throw error;
 }
 return {status:"pending_owner_approval",batch_id:batchId,platforms:versions.length};
}

// For v2 only, a trusted SHA-verified original + D1 receipt is the source
// registry. New video and image revisions do not need a source-code commit.
// Legacy v1 candidates still use their original reviewed source catalogue.
export function hasVerifiedFinishedMedia({media,object,receipt}){
 const m=media||{},o=object||{},r=receipt||{};
 const video=m.media_type==="video",format=String(m.format||"");
 const sha=String(m.sha256||"").toLowerCase(),sourceId=String(m.source_id||"");
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/.test(sourceId)||!/^[a-f0-9]{64}$/.test(sha)||
   !(video?format==="mp4":m.media_type==="image"&&["png","jpg"].includes(format)))return false;
 if(!o||!(o.size>24&&o.size<=(video?12:8)*1024*1024)||
   o.customMetadata?.source_id!==sourceId||o.customMetadata?.sha256!==sha||
   o.customMetadata?.source_kind!==(video?"verified_studio_video":"verified_studio_artwork")||
   o.customMetadata?.state!=="held"||o.httpMetadata?.contentType!==
   (video?"video/mp4":format==="png"?"image/png":"image/jpeg"))return false;
 return typeof r.transfer_id==="string"&&r.transfer_id.length>=8&&
   r.source_id===sourceId&&String(r.sha256||"").toLowerCase()===sha&&
   r.kind===(video?"social_video":"social_artwork")&&r.state==="verified_private";
}

// No repeated artistic/rights QA here. Only exact receipt, stored bytes,
// complete producer handoff and the existing ONE owner-approval boundary.
async function prepareFinishedV2(env,submission,now=new Date()){
 const m=submission?.media||{},video=m.media_type==="video";
 const sha=String(m.sha256||"").toLowerCase();
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/.test(String(m.source_id||""))||
   !/^[a-f0-9]{64}$/.test(sha)||!(video?m.format==="mp4":
   m.media_type==="image"&&["png","jpg"].includes(m.format)))
  return {status:"source_not_matched"};
 const key=video?"studio/"+sha+".mp4":"studio/artwork/"+sha+"."+m.format;
 const [obj,receipt]=await Promise.all([
  env.EWM_MEDIA.head(key),
  env.DB.prepare("SELECT transfer_id,kind,source_id,sha256,state FROM ewm_internal_transfer_receipts "+
   "WHERE kind=? AND source_id=? AND sha256=? AND state='verified_private' LIMIT 1")
   .bind(video?"social_video":"social_artwork",m.source_id,sha).first()
 ]);
 const hosted=hasVerifiedFinishedMedia({media:m,object:obj,receipt});
 if(!hosted)return {status:"original_media_not_received"};
 const checked=validateFinishedPostTransfer(submission,{source_id:m.source_id,
  sha256:sha,media_type:m.media_type,format:m.format,hosted,ambiguous_hash:false},now);
 if(!checked.ok)return {status:"upstream_package_invalid",reason:checked.status};
 const identity=await sha256(JSON.stringify({schema:submission.schema,media:checked.media,
  creative:checked.creative,variants:checked.variants}));
 const creativeId=asId(identity,1),batchId=asId(identity,2);
 if(await env.DB.prepare("SELECT id FROM social_batches WHERE id=? LIMIT 1").bind(batchId).first())
  return {status:"already_registered",batch_id:batchId};
 const versions=[];
 for(const v of checked.variants){
  const variantId=asId(identity,versions.length+3);
  const textHash=await sha256(JSON.stringify({platform:v.platform,title:v.title,
   body:v.body,hashtags:v.hashtags,cta_url:v.cta_url}));
  const snapshot={item_id:variantId,creative_id:creativeId,revision:1,
   platform:v.platform,account_label:v.account_label,account_id:v.account_id,
   youtube_made_for_kids:v.youtube_made_for_kids,concept:checked.creative.concept,
   audience:checked.creative.audience,objective:checked.creative.objective,
   title:v.title,body:v.body,hashtags:v.hashtags,cta_url:v.cta_url,
   media_type:v.media_type,asset_url:v.asset_url,asset_sha256:v.asset_sha256,
   studio_source_id:m.source_id,
   rights_basis:v.rights_basis,rights_evidence:v.rights_evidence,alt_text:v.alt_text,
   publish_at:v.publish_at,text_sha256:textHash,research:checked.creative.research,
   caveats:checked.creative.caveats,
   meta_external_link:v.meta_external_link===true,
   facebook_link_campaign:v.facebook_link_campaign||null};
  const quality={current_source_evidence_attached:true,
   source_claim_accuracy:"upstream_producer_checked",caveat_review:"upstream_producer_checked",
   platform_format_review:"upstream_producer_checked",rights_evidence_recorded:true,
   asset_bytes_verified:true,asset_content_type:video?"video/mp4":
    m.format==="png"?"image/png":"image/jpeg",asset_size_bytes:obj.size,
   asset_sha256:m.sha256,studio_source_id:m.source_id,
   producer_qa_evidence_ref:checked.producer_qa.evidence_ref,
   producer_qa_checked_at:checked.producer_qa.checked_at,
   production_checks_repeated:false,human_final_review_required:true};
  versions.push({id:variantId,value:v,textHash,quality,snapshot,
   itemHash:await sha256(JSON.stringify(snapshot))});
 }
 const items=versions.map(v=>({...v.snapshot,item_sha256:v.itemHash}));
 const manifest=await createImmutableManifest(items,batchId);
 if(!manifest.ok)return {status:"manifest_invalid"};
 const writes=[env.DB.prepare("INSERT INTO social_creatives "+
  "(id,revision,concept,audience,objective,cta_url,research_json,caveats_json,status,created_by) "+
  "VALUES (?,1,?,?,?,?,?,?,'ready',?)").bind(creativeId,checked.creative.concept,
    checked.creative.audience,checked.creative.objective,checked.creative.cta_url,
    safeJson(checked.creative.research),safeJson(checked.creative.caveats),
    "system:finished-social-intake")];
 for(const v of versions){
  const x=v.value;
  writes.push(env.DB.prepare("INSERT INTO social_variants "+
   "(id,creative_id,revision,platform,account_label,account_id,youtube_made_for_kids,title,body,"+
   "hashtags_json,cta_url,media_type,asset_url,asset_sha256,rights_basis,rights_evidence,alt_text,"+
   "publish_at,text_sha256,quality_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(v.id,creativeId,1,x.platform,x.account_label,x.account_id,
     x.youtube_made_for_kids===null?null:Number(x.youtube_made_for_kids),
     x.title,x.body,safeJson(x.hashtags),x.cta_url,x.media_type,x.asset_url,
     x.asset_sha256,x.rights_basis,x.rights_evidence,x.alt_text,x.publish_at,
     v.textHash,JSON.stringify(v.quality)));
 }
 const text=JSON.stringify(manifest.manifest);
 writes.push(env.DB.prepare("INSERT INTO social_batches "+
  "(id,status,manifest_json,manifest_sha256,created_by) "+
  "VALUES (?,'pending_owner_approval',?,?,?)")
  .bind(batchId,text,manifest.manifest_sha256,"system:finished-social-intake"));
 for(const item of items)writes.push(env.DB.prepare("INSERT INTO social_batch_items "+
  "(batch_id,item_id,creative_id,revision,platform,item_json,item_sha256) "+
  "VALUES (?,?,?,?,?,?,?)").bind(batchId,item.item_id,item.creative_id,item.revision,
   item.platform,JSON.stringify(item),item.item_sha256));
 try{await env.DB.batch(writes);}
 catch(error){
  if(await env.DB.prepare("SELECT id FROM social_batches WHERE id=? LIMIT 1")
   .bind(batchId).first())return {status:"already_registered",batch_id:batchId};
  throw error;
 }
 return {status:"pending_owner_approval",batch_id:batchId,platforms:versions.length,
  source_id:m.source_id,production_checks_repeated:false};
}

export async function runFinishedPostIntake(env,now=new Date()){
 if(env?.EWM_WORKER_PREVIEW==="isolated"||env?.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",registered:0};
 if(!env?.DB?.prepare||!env?.EWM_MEDIA)return {status:"storage_unavailable",registered:0};
 let rows;
 try {
  rows=await env.DB.prepare("SELECT transfer_id,held_payload FROM ewm_internal_transfer_receipts WHERE kind='social_post_package' AND state='held' AND held_payload IS NOT NULL AND (reason IS NULL OR reason NOT IN ('finished_post_registered_for_owner_review','finished_post_rejected_incomplete')) ORDER BY received_at DESC LIMIT ?")
   .bind(BOUNDED).all();
 }catch{return {status:"source_table_unavailable",registered:0};}
 let registered=0,already=0,pending=0,invalid=0;
 for(const record of rows.results||[]){
  try{
   const submission=JSON.parse(record.held_payload);
   const result=submission?.schema==="ewm-social-finished-post-v2"?
    await prepareFinishedV2(env,submission,now):await prepareOne(env,submission);
   if(["pending_owner_approval","already_registered"].includes(result.status)){
    if(result.status==="pending_owner_approval")registered++;else already++;
    await env.DB.prepare("UPDATE ewm_internal_transfer_receipts SET reason='finished_post_registered_for_owner_review' WHERE transfer_id=? AND kind='social_post_package' AND state='held'").bind(record.transfer_id).run();
   }else if(result.status==="original_media_not_received"||result.status==="source_not_matched")pending++;
   else{
    invalid++;
    // A rejected producer package must not occupy the first eight intake
    // slots on every future cron. Keep its audit receipt, never create an
    // approval batch, and accept a newly fixed producer version separately.
    await env.DB.prepare("UPDATE ewm_internal_transfer_receipts "+
     "SET reason='finished_post_rejected_incomplete' "+
     "WHERE transfer_id=? AND kind='social_post_package' AND state='held'")
     .bind(record.transfer_id).run();
   }
  }catch{invalid++;}
 }
 return {status:"processed",considered:(rows.results||[]).length,registered,already,pending_media:pending,invalid,posts_published:0};
}
