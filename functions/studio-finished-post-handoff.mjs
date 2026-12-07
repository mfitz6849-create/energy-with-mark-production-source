// Transport contract for COMPLETE, upstream-reviewed image or video posts.
// This is NOT a second creative, claims, logo, rights or safe-zone assessment.
// It checks only schema, producer's explicit completed-QA handoff, exact source,
// intended connected accounts, immutable media identity and a usable future time.
import {SOCIAL_DESTINATIONS} from "./social-content-policy.mjs";
import {inspectMetaCaption} from "./meta-caption-policy.mjs";

const HEX=/^[a-f0-9]{64}$/;
const SOURCE=/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/;
const CHECKS=["claims","rights","brand","media_playback","captions","accessibility","platform_format","safe_zones"];
const fail=reason=>({ok:false,status:reason});
const str=(x,min,max)=>typeof x==="string"&&x.trim().length>=min&&x.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x+"T00:00:00Z"));
const localMelbourneDay=now=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(now).filter(x=>x.type!=="literal").map(x=>[x.type,x.value]));
 return parts.year+"-"+parts.month+"-"+parts.day;
};

export function validateFinishedPostTransfer(input,source,now=new Date()){
 if(!input||input.schema!=="ewm-social-finished-post-v2"||typeof input!=="object"||Array.isArray(input))
  return fail("not_a_finished_post_package");
 const media=input.media||{},qa=input.producer_qa||{},creative=input.creative||{};
 if(!SOURCE.test(String(media.source_id||""))||!HEX.test(String(media.sha256||""))||
    !["video","image"].includes(media.media_type)||!["mp4","png","jpg"].includes(media.format)||
    (media.media_type==="video")!==(media.format==="mp4"))
  return fail("invalid_media_identity");
 if(!source||source.source_id!==media.source_id||source.sha256!==media.sha256||
    source.media_type!==media.media_type||source.format!==media.format||
    source.hosted!==true||source.ambiguous_hash===true)
  return fail("exact_original_not_received");
 // The producer must declare the completed checks, with a dated provenance
 // reference and the same final media fingerprint. This is an attestation,
 // never a claim that the CRM independently repeated its production work.
 if(qa.status!=="all_passed"||qa.media_sha256!==media.sha256||
    !day(qa.checked_at)||qa.checked_at>localMelbourneDay(now)||
    Date.parse(qa.checked_at+"T00:00:00Z")<Date.parse(localMelbourneDay(now)+"T00:00:00Z")-15*86400000||
    !str(qa.evidence_ref,12,400)||!qa.checks||
    CHECKS.some(k=>qa.checks[k]!==true)||
    (media.media_type==="video"&&qa.checks.audio!==true))
  return fail("producer_handoff_not_complete");
 if(!str(media.rights_basis,5,32)||!["original_generated","owner_created","licensed"].includes(media.rights_basis)||
    !str(media.rights_evidence,25,1800))
  return fail("producer_rights_reference_missing");
 if(!str(creative.concept,5,240)||!str(creative.audience,2,120)||
    !str(creative.objective,5,240)||creative.cta_url!=="https://energywithmark.com.au/"||
    !Array.isArray(creative.research)||creative.research.length<1||creative.research.length>12||
    !Array.isArray(creative.caveats)||creative.caveats.length>12)
  return fail("incomplete_post_brief");
 // Research is evidence supplied by the producer. Never re-fetch it here.
 if(creative.research.some(r=>!r||!str(r.claim,8,500)||!str(r.url,10,1200)||
    !day(r.checked_at)||!day(r.recheck_by))||
    creative.caveats.some(c=>!str(c,8,500)))
  return fail("producer_evidence_incomplete");
 const posts=input.platform_posts;
 if(!Array.isArray(posts)||posts.length<1||posts.length>4)return fail("platform_copy_missing");
 const seen=new Set(),variants=[];
 for(const p of posts){
  const dest=SOCIAL_DESTINATIONS[p?.platform];
  if(!dest||seen.has(p.platform)||p.account_id!==dest.account_id||
     (p.platform==="youtube"&&media.media_type!=="video")||
     (p.platform==="youtube"&&typeof p.youtube_made_for_kids!=="boolean"))
   return fail("wrong_or_duplicate_destination");
  seen.add(p.platform);
  const when=Date.parse(p.publish_at);
  if(!str(p.title,5,200)||!str(p.body,20,5000)||!str(p.alt_text,8,800)||
     !Array.isArray(p.hashtags)||p.hashtags.length>12||
     p.hashtags.some(tag=>typeof tag!=="string"||!/^#[A-Za-z0-9_]{2,35}$/.test(tag))||
     !Number.isFinite(when)||when<=now.getTime()+10*60_000)
   return fail("unfinished_caption_or_schedule");
  // Upstream producers choose a link-free public CTA by default. A Facebook
  // link campaign can be presented to the owner as an explicit exception;
  // actual monthly platform capacity is checked again BEFORE scheduling.
  const meta=inspectMetaCaption({platform:p.platform,title:p.title,body:p.body,
   first_comment:p.first_comment||"",pinned_comment:p.pinned_comment||"",
   comments:p.comments||null,publish_at:p.publish_at,
   facebook_link_campaign:p.facebook_link_campaign||null});
  if(!meta.ok)return fail(meta.reason);
  const url="https://energywithmark.com.au/api/"+
   (media.media_type==="video"?"social-video-media/":"social-post-media/")+
   media.sha256+"."+media.format;
  variants.push({platform:p.platform,title:p.title.trim(),body:p.body.trim(),
   hashtags:p.hashtags,alt_text:p.alt_text.trim(),publish_at:new Date(when).toISOString(),
   account_id:dest.account_id,account_label:dest.account_label,cta_url:creative.cta_url,
   media_type:media.media_type,asset_url:url,asset_sha256:media.sha256,
   youtube_made_for_kids:p.platform==="youtube"?p.youtube_made_for_kids:null,
   rights_basis:media.rights_basis,rights_evidence:media.rights_evidence,
   meta_external_link:meta.has_external_link,
   facebook_link_campaign:meta.facebook_link_campaign});
 }
 return {ok:true,creative,media,producer_qa:qa,variants,source,approval_required:true,
  production_checks_repeated:false,posts_published:0};
}
