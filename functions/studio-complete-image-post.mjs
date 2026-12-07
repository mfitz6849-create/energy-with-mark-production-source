// Pure validation of ONE finished, sourced, image-based social package.
// Producing a package is NOT an owner approval or proof of image rights.
// Current public posts, estimate accuracy and scheduling require later checks.
import {validateCreative,validateVariant,SOCIAL_DESTINATIONS} from "./social-content-policy.mjs";
import {melbourneDateKey} from "./melbourne-time.mjs";
const HEX=/^[0-9a-f]{64}$/i;
const SOURCE_ID=/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/;
const ISO_DAY=/^\d{4}-\d{2}-\d{2}$/;
const err=message=>({ok:false,error:message});
export function validateCompleteImagePostPackage(packageInput,source,now=new Date()){
 if(!packageInput||typeof packageInput!=="object"||Array.isArray(packageInput)||
    packageInput.schema!=="ewm-social-complete-image-post-v1")
  return err("Choose an Energy With Mark finished-image post package (version 1).");
 const art=packageInput.artwork,posts=packageInput.platform_posts;
 if(!art||typeof art!=="object"||!SOURCE_ID.test(String(art.source_id||""))||
    !HEX.test(String(art.sha256||""))||!["png","jpg"].includes(art.format))
  return err("The post requires an exact original Studio artwork ID, SHA-256 and PNG/JPEG format.");
 if(!source||source.hosted!==true||source.ambiguous_hash||
    source.source_id!==art.source_id||source.sha256!==String(art.sha256).toLowerCase()||
    source.format!==art.format)
  return err("The genuine current Studio image is not yet verified in the private business media store.");
 if(!Array.isArray(posts)||posts.length<1||posts.length>3)
  return err("A normal image post must have one to three finished platform captions.");
 const creative=validateCreative(packageInput.creative);
 if(!creative.ok)return creative;
 const rights=String(art.rights_basis||"");
 const rightsEvidence=String(art.rights_evidence||"").trim();
 if(!["original_generated","owner_created","licensed"].includes(rights)||
    rightsEvidence.length<25||rightsEvidence.length>1500)
  return err("The original artwork needs a real recorded creation or licence basis for owner review.");
 const brand=art.brand_review||{};
 const qaTime=Date.parse(String(brand.checked_at||"")+"T00:00:00Z");
 if(!ISO_DAY.test(String(brand.checked_at||""))||
    !Number.isFinite(qaTime)||new Date(qaTime).toISOString().slice(0,10)!==brand.checked_at||
    brand.checked_at>melbourneDateKey(now)||
    qaTime<now.getTime()-15*24*60*60*1000||
    String(brand.notes||"").trim().length<12||
    brand.correct_current_logo!==true)
  return err("The finished artwork needs a dated brand/actual-logo review and a specific QA note.");
 const url="https://energywithmark.com.au/api/social-post-media/"+source.sha256+"."+source.format;
 const validated=[],seen=new Set();
 for(const post of posts){
  if(!post||!["facebook","instagram","tiktok"].includes(post.platform)||seen.has(post.platform))
   return err("Choose each supported image platform once (Facebook, Instagram or TikTok).");
  seen.add(post.platform);
  if(!Array.isArray(post.hashtags)||post.hashtags.length>12||
     post.hashtags.some(t=>typeof t!=="string"||!/^#[A-Za-z0-9_]{2,35}$/.test(t)))
   return err("Use zero to twelve relevant, simple hashtags for each platform.");
  const destination=SOCIAL_DESTINATIONS[post.platform];
  const clean={platform:post.platform,account_id:destination?.account_id,
   title:String(post.title||""),body:String(post.body||""),
   hashtags:post.hashtags,alt_text:String(post.alt_text||""),
   publish_at:post.publish_at,media_type:"image",
   cta_url:creative.value.cta_url,asset_url:url,asset_sha256:source.sha256,
   rights_basis:rights,rights_evidence:rightsEvidence};
  const checked=validateVariant(clean,now);
  if(!checked.ok)return err(post.platform+": "+checked.error);
  // A "video" or explicit variant URL supplied by a package cannot be used
  // to convert a held image into a different unverified media object.
  if(post.media_type&&post.media_type!=="image")return err("This package is only for finished single-image posts.");
  if(post.asset_url&&post.asset_url!==url)return err("The saved artwork URL differs from the verified original.");
  if(post.asset_sha256&&String(post.asset_sha256).toLowerCase()!==source.sha256)
   return err("The saved artwork fingerprint changed.");
  validated.push(checked.value);
 }
 return {ok:true,creative:creative.value,artwork:{source_id:source.source_id,sha256:source.sha256,
   format:source.format,rights_basis:rights,rights_evidence:rightsEvidence,
   brand_review:{checked_at:brand.checked_at,correct_current_logo:true,notes:String(brand.notes).trim()}},
  variants:validated,canonical_url:url,approval_required:true,auto_publish:false};
}
