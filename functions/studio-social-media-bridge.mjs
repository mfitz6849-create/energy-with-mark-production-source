// Exact Studio artwork binding for the existing Social Workspace. The
// canonical URL is public ONLY after a separate immutable owner batch
// approval. During owner review only verified transfer evidence and R2 object
// identity are checked; the original SHA was verified once on upload.
import {verifyHostedAsset} from "./social-content-policy.mjs";
import {verifyPrivateMedia} from "./private-media-verification.mjs";
const canonical=/^https:\/\/energywithmark\.com\.au\/api\/social-post-media\/([0-9a-f]{64})\.(png|jpg)$/;
const allowedMime={png:"image/png",jpg:"image/jpeg"};
const MAX=8*1024*1024;

const canonicalVideo=/^https:\/\/energywithmark\.com\.au\/api\/social-video-media\/([0-9a-f]{64})\.mp4$/;
export function studioVideoReference(value,hash,mediaType){
 const m=canonicalVideo.exec(String(value||""));
 if(!m)return null;
 if(mediaType!=="video"||m[1]!==String(hash||"").toLowerCase())return {invalid:true};
 return {hash:m[1],format:"mp4",mime:"video/mp4",key:"studio/"+m[1]+".mp4",
  ownerPreview:"/api/crm/media-preview/"+m[1]+".mp4"};
}

export function studioArtworkReference(value,hash,mediaType){
 const m=canonical.exec(String(value||""));
 if(!m)return null;
 if(mediaType!=="image"||m[1]!==String(hash||"").toLowerCase())return {invalid:true};
 return {hash:m[1],format:m[2],mime:allowedMime[m[2]],
  key:"studio/artwork/"+m[1]+"."+m[2],
  ownerPreview:"/api/crm/artwork-preview/"+m[1]+"."+m[2]};
}
export async function verifySocialPostMedia(env,value,hash,mediaType){
 const internal=studioArtworkReference(value,hash,mediaType)||
  studioVideoReference(value,hash,mediaType);
 if(!internal)return verifyHostedAsset(value,hash,mediaType);
 if(internal.invalid)throw Error("Original studio artwork URL and fingerprint do not match.");
 if(!env?.EWM_MEDIA)throw Error("Private studio media storage is not available.");
 if(internal.format==="mp4"){
  // Media bytes were SHA-256 verified at internal-transfer intake. Owner
  // review only checks the same immutable R2 object identity; it does NOT
  // rerun creative, rights, brand, audio or native-platform checks.
  const head=await env.EWM_MEDIA.head(internal.key);
  if(!head||head.size<24||head.size>12*1024*1024||
   head.customMetadata?.sha256!==internal.hash||
   head.customMetadata?.source_kind!=="verified_studio_video"||
   head.customMetadata?.state!=="held"||
   !String(head.customMetadata?.source_id||"")||
   head.httpMetadata?.contentType!=="video/mp4")
   throw Error("The exact privately ingested video is not available for owner review.");
  return {content_type:"video/mp4",size_bytes:head.size,
   verified_sha256:internal.hash,private_until_owner_approval:true};
 }
 // The original image bytes were SHA-256 checked at private intake.
 // Owner review and provider handoff MUST NOT download/hash or re-run creative QA.
 // Read the immutable transfer proof and R2 object identity instead.
 const head=await env.EWM_MEDIA.head(internal.key);
 if(!head||head.size<24||head.size>MAX||
  head.customMetadata?.sha256!==internal.hash||
  head.customMetadata?.source_kind!=="verified_studio_artwork"||
  head.customMetadata?.state!=="held"||
  !String(head.customMetadata?.source_id||"")||
  head.httpMetadata?.contentType!==internal.mime)
  throw Error("The exact private Studio artwork has not been verified and stored.");
 const proofKey="studio/transfer-proof/"+internal.hash+".json";
 const verified=await env.EWM_MEDIA.get(proofKey);
 let matched=false;
 if(verified&&verified.size<1800){
  try{
   const proof=await verified.json();
   matched=proof?.schema==="ewm-private-transfer-proof-v1"&&
    proof.sha256===internal.hash&&
    proof.source_id===head.customMetadata.source_id&&
    proof.key===internal.key&&proof.size===head.size&&
    typeof head.etag==="string"&&head.etag.length>0&&proof.etag===head.etag&&
    typeof proof.verified_at==="string"&&!Number.isNaN(Date.parse(proof.verified_at));
  }catch{/* Invalid or missing old transfer proof requires one bounded repair. */}
 }
 if(!matched){
  // Legacy owner-uploaded images may predate the transfer-proof record.
  // Verify their bytes exactly ONCE and save the reusable proof. Never
  // simply trust unproved metadata, and never accept changed media.
  const actual=await verifyPrivateMedia(env.EWM_MEDIA,internal.key,{
   sha256:internal.hash,source_id:head.customMetadata.source_id,
   size:head.size,mime:internal.mime,kind:"verified_studio_artwork"
  });
  if(!actual)throw Error("The private Studio artwork differs from its original verified transfer.");
  const proof={schema:"ewm-private-transfer-proof-v1",
   sha256:internal.hash,source_id:head.customMetadata.source_id,
   size:head.size,key:internal.key,etag:head.etag||null,verified_at:new Date().toISOString()};
  await env.EWM_MEDIA.put(proofKey,JSON.stringify(proof),{
   httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}
  });
 }
 return {content_type:internal.mime,size_bytes:head.size,
  verified_sha256:internal.hash,private_until_owner_approval:true,
  production_checks_repeated:false,verification:"original_verified_transfer_proof"};
}
