import {loadPrivateStudioPolicy} from "../../private-studio-catalogues.mjs";
// Owner-only ingestion of the EXACT original finished artwork referenced by
// saved Social Media Studio catalogues. The private R2 object is HELD and never
// authorises public asset serving, post review, publication or caption release.
import {verifyPrivateMedia} from "../../private-media-verification.mjs";
import {requireOwner, type Env} from "../../_auth";
import {screenRecentStudioCandidates} from "../../studio-candidate-version-policy.mjs";
import {validateStudioLibraryItem} from "../../studio-library-intake.mjs";
import {sha256} from "../../social-content-policy.mjs";

type E=Env&{EWM_MEDIA?:R2Bucket};
const MAX=8*1024*1024;
const CATALOG_LIMIT=200;
const hex=/^[a-f0-9]{64}$/i;
const response=(value:unknown,status=200)=>Response.json(value,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"
}});
const key=(sha:string,ext:string)=>"studio/artwork/"+sha+"."+ext;
const imageFormat=(bytes:Uint8Array):"png"|"jpg"|null=>{
 if(bytes.length>=24&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&
    bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)
  return "png";
 if(bytes.length>=64&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)
  return "jpg";
 return null;
};
function eligible(RECENT_HELD_STUDIO_CANDIDATES:any[]){
 const entries=screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES);
 const valid=entries.filter((e:any)=>e.kind==="static_artwork"&&
  e.eligible_for_owner_intake===true&&validateStudioLibraryItem(e).ok&&
  hex.test(String(e.source_sha256||""))&&
  /\.(?:png|jpe?g)$/i.test(String(e.asset_member||e.library_path||"")))
  .slice(0,CATALOG_LIMIT)
  .map((e:any)=>({
   source_id:String(e.source_id),title:String(e.title),
   sha256:String(e.source_sha256).toLowerCase(),
   library_path:String(e.library_path),asset_member:String(e.asset_member||""),
   format:/\.(?:jpg|jpeg)$/i.test(String(e.asset_member||e.library_path))?"jpg":"png"
  }));
 const hashes=new Map<string,number>();
 for(const e of valid)hashes.set(e.sha256,(hashes.get(e.sha256)||0)+1);
 return valid.map(e=>({...e,ambiguous_hash:(hashes.get(e.sha256)||0)!==1}));
}
function verified(object:R2Object|null|undefined,c:{source_id:string;sha256:string;format:string}){
 return Boolean(object&&object.size>0&&object.size<=MAX&&
  object.customMetadata?.sha256===c.sha256&&
  object.customMetadata?.source_id===c.source_id&&
  object.customMetadata?.source_kind==="verified_studio_artwork"&&
  object.customMetadata?.state==="held"&&
  object.httpMetadata?.contentType===(c.format==="png"?"image/png":"image/jpeg"));
}
const preview=(request:Request,c:{sha256:string;format:string})=>
 new URL(request.url).origin+"/api/crm/artwork-preview/"+c.sha256+"."+c.format;

export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(new URL(request.url).hostname.toLowerCase()!=="energywithmark.com.au"||
    !await requireOwner(request,env))return response({error:"Owner sign-in required."},401);
 try{
  const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
  if(!policy)return response({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
  const {RECENT_HELD_STUDIO_CANDIDATES}=policy;
  const candidates=eligible(RECENT_HELD_STUDIO_CANDIDATES);
  if(!env.EWM_MEDIA)return response({configured:false,
   items:candidates.map(c=>({...c,hosted:false,owner_preview_url:null})),
   ready_for_publication:false,reason:"Existing Cloudflare private media binding is unavailable. Source records remain held."});
  const items=await Promise.all(candidates.map(async c=>{
   const object=await env.EWM_MEDIA!.head(key(c.sha256,c.format));
   const hosted=!c.ambiguous_hash&&verified(object,c);
   return {...c,hosted,owner_preview_url:hosted?preview(request,c):null,
    proposed_post_media_url:hosted?"https://energywithmark.com.au/api/social-post-media/"+c.sha256+"."+c.format:null,
    proposed_media_public:false,
    public_media_condition:"Exact owner-approved social batch required; rights, sources, captions and platform review remain separate."};
  }));
  return response({configured:true,items,verified_hosted_files:items.filter(x=>x.hosted).length,
   ready_for_publication:false,post_scheduled:false,
   notice:"Original artwork stored privately as HELD. Source research, rights, captions and exact post approval remain separate."});
 }catch{return response({error:"Original artwork inventory could not be verified. Nothing was made public."},503);}
};

export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 const url=new URL(request.url);
 if(url.hostname.toLowerCase()!=="energywithmark.com.au"||
    !await requireOwner(request,env))return response({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==url.origin)
  return response({error:"Artwork transfer must start in the signed-in owner workspace."},403);
 if(!env.EWM_MEDIA)return response({error:"Private Cloudflare artwork storage is not connected."},503);
 const sourceId=String(request.headers.get("x-ewm-source-id")||"").trim();
 const policy=await loadPrivateStudioPolicy(env.EWM_MEDIA);
 if(!policy)return response({error:"Protected Studio evidence unavailable. No approval or release is certified."},503);
 const {RECENT_HELD_STUDIO_CANDIDATES}=policy;
 const candidates=eligible(RECENT_HELD_STUDIO_CANDIDATES);
 const candidate=candidates.find(c=>c.source_id===sourceId);
 if(!candidate||candidate.ambiguous_hash)
  return response({error:"The artwork is not an unambiguous current Studio source. It remains held."},409);
 const type=(request.headers.get("content-type")||"").split(";")[0].toLowerCase().trim();
 const expectedType=candidate.format==="png"?"image/png":"image/jpeg";
 if(type!==expectedType&&type!=="application/octet-stream")
  return response({error:"The finished image type does not match the source artwork."},415);
 const declared=Number(request.headers.get("content-length")||"0");
 if(!Number.isFinite(declared)||declared>MAX)return response({error:"The artwork exceeds the 8 MB limit."},413);
 if(!request.body)return response({error:"No original artwork file was provided."},400);
 try{
  // Hard stream bound even if the client omits Content-Length.
  const reader=request.body.getReader();const parts:Uint8Array[]=[];let total=0;
  try{
   while(true){
    const {done,value}=await reader.read();if(done)break;
    total+=value.byteLength;
    if(total>MAX){await reader.cancel("artwork exceeds limit");return response({error:"Image exceeds 8 MB."},413);}
    parts.push(value);
   }
  }finally{reader.releaseLock();}
  if(!total)return response({error:"The artwork file was empty."},400);
  const bytes=new Uint8Array(total);let at=0;
  for(const chunk of parts){bytes.set(chunk,at);at+=chunk.byteLength;}
  if(imageFormat(bytes)!==candidate.format)
   return response({error:"The bytes do not contain the expected PNG or JPEG artwork."},415);
  const digest=await sha256(bytes);
  if(digest!==candidate.sha256)
   return response({error:"The artwork does not match the exact current Studio source fingerprint. Nothing stored."},409);
  const objectKey=key(candidate.sha256,candidate.format);
  const proof={sha256:digest,source_id:candidate.source_id,size:bytes.length,mime:expectedType,kind:"verified_studio_artwork"};
  // Cache the immutable SHA-verified media transfer proof once at original upload.
  // No claims, brand, captions, music, rights or safe-zone checks run in the CRM.
  const saveProof=async()=>{
   try{
    const savedHead=await env.EWM_MEDIA.head(objectKey);
    if(!savedHead||savedHead.size!==bytes.length||savedHead.customMetadata?.sha256!==digest)return;
    await env.EWM_MEDIA.put("studio/transfer-proof/"+digest+".json",JSON.stringify({
     schema:"ewm-private-transfer-proof-v1",source_id:candidate.source_id,
     sha256:digest,size:bytes.length,key:objectKey,etag:savedHead.etag||null,verified_at:new Date().toISOString()
    }),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}});
   }catch{/* If proof storage fails, a single exact-byte verification repairs it at first owner review. */}
  };
  const old=await env.EWM_MEDIA.head(objectKey);
  if(old){
   if(!await verifyPrivateMedia(env.EWM_MEDIA,objectKey,proof))
    return response({error:"Conflicting media exists in storage; it was not overwritten."},409);
   await saveProof();
   return response({ok:true,already_hosted:true,source_id:candidate.source_id,sha256:digest,
    owner_preview_url:preview(request,candidate),private_held:true,approved:false,published:false},200);
  }
  const stored=await env.EWM_MEDIA.put(objectKey,bytes.buffer,{
   httpMetadata:{contentType:expectedType,cacheControl:"private, no-store",contentDisposition:"inline"},
   customMetadata:{source_id:candidate.source_id,sha256:digest,source_kind:"verified_studio_artwork",
    state:"held",library_member:candidate.asset_member.slice(0,120)}
  });
  const checked=await verifyPrivateMedia(env.EWM_MEDIA,objectKey,proof);
  if(!stored||!checked)
   return response({error:"Cloudflare has not confirmed the private artwork transfer."},503);
  await saveProof();
  return response({ok:true,already_hosted:false,source_id:candidate.source_id,sha256:digest,
   owner_preview_url:preview(request,candidate),private_held:true,approved:false,published:false},201);
 }catch{
  return response({error:"Original artwork could not be checked or stored; original Library work is unchanged."},503);
 }
};
