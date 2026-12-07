import {loadPrivateStudioPolicy} from "../../../functions/private-studio-catalogues.mjs";
// Zero-extra-subscription, cross-business INTERNAL file transfer via the
// already connected Gmail sender -> Lark Mail inbox -> scheduled Worker.
// This is an intake/quarantine, NOT content approval, marketing permission,
// customer contact, assessment delivery, public hosting or publication.
import { screenRecentStudioCandidates } from "../../../functions/studio-candidate-version-policy.mjs";
import { validateStudioLibraryItem } from "../../../functions/studio-library-intake.mjs";
import { sha256 } from "../../../functions/social-content-policy.mjs";
import {validateProspect} from "../../../functions/acquisition-policy.mjs";

const SUBJECT=/^EWM INTERNAL TRANSFER V1 ([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const SENDER="mark.fitzpatrick@classaenergy.com.au";
const HASH=/^[0-9a-f]{64}$/i;
const MAX_IMAGE=8*1024*1024,MAX_VIDEO=12*1024*1024,MAX_ARCHIVE=18*1024*1024,MAX_JSON=600000;
const TYPES=Object.freeze({
 social_artwork:{extensions:["png","jpg","jpeg"],max:MAX_IMAGE,storage:"r2"},
 social_video:{extensions:["mp4"],max:MAX_VIDEO,storage:"r2"},
 social_post_package:{extensions:["json"],max:24000,storage:"d1"},
 // Schedules reported by an approved connected ChatGPT publishing service.
 // The worker validates the exact owner-approved item before saving a private,
 // explicitly unverified receipt. This never grants posting permission.
 social_schedule_receipt:{extensions:["json"],max:24000,storage:"d1"},
 national_prospect_research:{extensions:["json"],max:MAX_JSON,storage:"d1"},
 assessment_manifest:{extensions:["json"],max:40000,storage:"d1"},
 knowledge_hub:{extensions:["json"],max:MAX_JSON,storage:"d1"},
 // Original research content is quarantined for specialist review only.
 historical_research:{extensions:["json"],max:180000,storage:"d1"},
 library_archive:{extensions:["zip"],max:MAX_ARCHIVE,storage:"r2_archive"}
});
const hashBytes=async bytes=>sha256(bytes);
const formatImage=bytes=>bytes.length>=24&&[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)?
 "png":bytes.length>=64&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255?"jpg":null;
const isMp4=bytes=>bytes.length>=16&&String.fromCharCode(...bytes.subarray(4,8))==="ftyp";
const isZip=bytes=>bytes.length>=100&&bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4;
const safeName=name=>typeof name==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.-]{2,120}$/.test(name)&&!name.includes("..");
const parseJson=raw=>{try{return JSON.parse(raw)}catch{return null}};
const sourceCandidates=(RECENT_HELD_STUDIO_CANDIDATES)=>screenRecentStudioCandidates(RECENT_HELD_STUDIO_CANDIDATES)
 .filter(x=>x.eligible_for_owner_intake===true&&validateStudioLibraryItem(x).ok);

export function classifyInternalTransfer(message,body){
 const m=SUBJECT.exec(String(message?.subject||""));
 if(!m)return {ok:false,ignore:true,reason:"not_transfer"};
 // A visible From header alone is NOT authenticated consent or evidence of
 // origin. Check original media digest against the trusted source catalogue;
 // all other payloads are staged HELD without executing their instructions.
 if(String(message?.head_from?.mail_address||"").trim().toLowerCase()!==SENDER)
  return {ok:false,ignore:true,reason:"sender_mismatch"};
 const e=parseJson(body);
 if(!e||e.schema!=="ewm-business-internal-transfer-v1"||
    e.transfer_id!==m[1]||!TYPES[e.kind]||
    !safeName(e.filename)||!HASH.test(String(e.sha256||""))||
    !Number.isInteger(e.bytes)||e.bytes<20||e.bytes>TYPES[e.kind].max||
    !TYPES[e.kind].extensions.includes(String(e.filename).split(".").pop().toLowerCase())||
    !Array.isArray(message.attachments))
  return {ok:false,reason:"invalid_envelope"};
 const originals=message.attachments.filter(a=>a&&!a.is_inline);
 if(originals.length!==1||!originals[0].id||originals[0].filename!==e.filename)
  return {ok:false,reason:"wrong_attachment"};
 if(["social_artwork","social_video","library_archive"].includes(e.kind)&&
    !(typeof e.source_id==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/.test(e.source_id)))
  return {ok:false,reason:"missing_studio_source"};
 return {ok:true,transfer_id:e.transfer_id.toLowerCase(),kind:e.kind,filename:e.filename,
  source_id:e.source_id||"",sha256:e.sha256.toLowerCase(),bytes:e.bytes,
  attachment_id:String(originals[0].id),maximum:TYPES[e.kind].max,storage:TYPES[e.kind].storage};
}
function exactStudioSource(v,policy){
 if(!policy)return null;
 const {RECENT_HELD_STUDIO_CANDIDATES,getStudioVisualHold}=policy;
 const c=sourceCandidates(RECENT_HELD_STUDIO_CANDIDATES).filter(x=>x.source_id===v.source_id&&
  x.source_sha256.toLowerCase()===v.sha256&&
  x.kind===(v.kind==="social_video"?"video":"static_artwork"));
 if(c.length>1)return null;
 if(c.length===0){
  // The old finite source catalogue must not block all genuinely new media.
  // These EWM files enter PRIVATE quarantine only: no approval or public action
  // until exact SHA, producer evidence, immutable batch and owner decision.
  // Reject aliases of historic hashes and versions with an explicit visual hold.
  if(!/^EWM_[A-Za-z0-9][A-Za-z0-9_.-]{3,74}$/.test(v.source_id)||
   getStudioVisualHold(v.sha256,v.source_id)||
   RECENT_HELD_STUDIO_CANDIDATES.some(x=>
    String(x.source_sha256||"").toLowerCase()===v.sha256))return null;
  const extension=v.filename.split(".").pop().toLowerCase();
  if(v.kind==="social_video"&&extension!=="mp4")return null;
  if(v.kind==="social_artwork"&&!["png","jpg","jpeg"].includes(extension))return null;
  return {source_id:v.source_id,source_sha256:v.sha256,
   kind:v.kind==="social_video"?"video":"static_artwork",
   asset_member:v.filename,library_path:"private-transfer/"+v.filename,intake_only:true};
 }
 const other=sourceCandidates(RECENT_HELD_STUDIO_CANDIDATES).filter(x=>x.kind===c[0].kind&&x.source_sha256.toLowerCase()===v.sha256);
 if(other.length!==1)return null;
 if(v.kind==="social_video"){
  if(getStudioVisualHold(v.sha256,v.source_id)||!c[0].library_path.toLowerCase().endsWith(".mp4"))return null;
 }else{
  const ext=String(c[0].asset_member||c[0].library_path).split(".").pop().toLowerCase();
  const actual=ext==="jpeg"?"jpg":ext;
  const chosen=v.filename.split(".").pop().toLowerCase();
  if(!["png","jpg"].includes(actual)||actual!==(chosen==="jpeg"?"jpg":chosen))return null;
 }
 return c[0];
}
function validateDownloadedBytes(v,bytes,policy){
 if(bytes.length!==v.bytes||bytes.length>v.maximum)return "size_mismatch";
 if(v.kind==="social_artwork"){
  if(!exactStudioSource(v,policy))return "studio_source_not_current";
  const expected=v.filename.toLowerCase().endsWith(".png")?"png":"jpg";
  if(formatImage(bytes)!==expected)return "image_format_invalid";
 }
 if(v.kind==="social_video"&&(!exactStudioSource(v,policy)||!isMp4(bytes)))
  return "studio_video_held_or_invalid";
 if(v.kind==="library_archive"&&(!policy?.exactTrustedArchive(v)||!isZip(bytes)))
  return "untrusted_archive_or_zip_invalid";
 if(v.storage==="d1"){
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if(!parseJson(raw)||raw.includes("\u0000"))return "json_invalid";
 }
 return null;
}
export const oneAllowedDownload=urlValue=>{
 try{
  const url=new URL(urlValue);
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash)return null;
  const host=url.hostname.toLowerCase();
  // Lark currently documents api-drive-stream.blmpb.com signed URLs.
  // Never follow arbitrary links supplied inside an email.
  if(host!=="api-drive-stream.blmpb.com"&&
     host!=="internal-api-drive-stream-jp.larksuite.com"&&
     host!=="open.larksuite.com"&&host!=="open.feishu.cn")return null;
  return url.href;
 }catch{return null}
};
// Diagnose only the Lark-issued hostname, never its signed URL, query, or credentials.
// Rejection remains fail-closed: diagnosis grants NO permission to fetch a new host.
export function safeAttachmentUrlRejection(raw){
 let u;
 try{u=new URL(raw)}catch{return "attachment_download_url_malformed"}
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)
  return "attachment_download_url_shape_rejected";
 const host=u.hostname.toLowerCase();
 if(!/^[a-z0-9.-]{1,120}$/.test(host)||host.includes(".."))
  return "attachment_download_host_unverified";
 return "attachment_download_host_"+host.replaceAll(".","_").slice(0,64);
}
async function downloadAttachment(env,token,messageId,v,transport=fetch){
 const u=new URL("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/me/messages/"+
  encodeURIComponent(messageId)+"/attachments/download_url");
 u.searchParams.append("attachment_ids",v.attachment_id);
 const resp=await transport(u,{headers:{authorization:"Bearer "+token,accept:"application/json"},
  redirect:"manual"});
 if(!resp.ok||resp.redirected)throw Error("attachment_url_unavailable");
 const j=await resp.json();
 if(j.code!==0)throw Error("attachment_url_refused");
 const candidate=(j.data?.download_urls||[]).find(x=>String(x.attachment_id)===v.attachment_id);
 const signed=oneAllowedDownload(candidate?.download_url);
 if(!signed)throw Error(safeAttachmentUrlRejection(candidate?.download_url));
 const file=await transport(signed,{redirect:"manual",headers:{accept:"application/octet-stream"}});
 if(!file.ok||file.redirected)throw Error("attachment_download_failed");
 const length=Number(file.headers.get("content-length")||"0");
 if(length>v.maximum)return {ok:false,reason:"too_large"};
 if(!file.body)throw Error("attachment_empty");
 const reader=file.body.getReader(),parts=[];let size=0;
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>v.maximum){await reader.cancel("bounded");return {ok:false,reason:"too_large"}}
   parts.push(value);
  }
 }finally{try{reader.releaseLock()}catch{}}
 const bytes=new Uint8Array(size);let offset=0;
 for(const chunk of parts){bytes.set(chunk,offset);offset+=chunk.length}
 return {ok:true,bytes};
}
async function ensureLedger(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS ewm_internal_transfer_receipts ("+
  "transfer_id TEXT PRIMARY KEY, message_id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,"+
  "source_id TEXT, filename TEXT NOT NULL, sha256 TEXT NOT NULL, byte_size INTEGER NOT NULL,"+
  "state TEXT NOT NULL CHECK(state IN ('held','verified_private','blocked')),"+
  "storage_key TEXT, held_payload TEXT, reason TEXT, received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS ewm_internal_transfer_errors ("+
  "message_id TEXT PRIMARY KEY, code TEXT NOT NULL, occurrences INTEGER NOT NULL DEFAULT 1,"+
  "last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}
async function saveSafeFailure(db,messageId,code){
 if(!messageId||!/^[a-z0-9_-]{4,100}$/i.test(code))return;
 try{
  await db.prepare("INSERT INTO ewm_internal_transfer_errors (message_id,code) VALUES (?,?) "+
   "ON CONFLICT(message_id) DO UPDATE SET code=excluded.code, "+
   "occurrences=occurrences+1,last_seen_at=CURRENT_TIMESTAMP").bind(messageId,code).run();
 }catch{/* Diagnostics never stop normal customer mail. */}
}
// Research-only imports are deliberately not contact-ready. Even if a
// connected agent's source JSON claims permission, do not accept that claim.
// Contact eligibility, role relevance and current suppression require the
// existing independent evidence controls before any outreach draft or send.
async function researchOnlyStatements(env,raw,transferId){
 const incoming=parseJson(raw);
 if(!incoming||incoming.schema!=="ewm-national-research-only-v1"||
  !Array.isArray(incoming.prospects)||incoming.prospects.length<1||
  incoming.prospects.length>100)return null;
 const table=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='acquisition_prospects'").first();
 if(!table?.name)return null;
 const statements=[];
 const seen=new Set();
 for(const prospect of incoming.prospects){
  if(!prospect||prospect.source_type!=="public_business_source")continue;
  const rawCandidate={...prospect,source_type:"public_business_source",
   verified_facts:"Internal transfer — source still needs independent checking. "+
    String(prospect.verified_facts||"").slice(0,1100),
   contact_basis:"none",contact_evidence:"",
   contact_address_source_url:null,contact_expectation_evidence:""};
  const checked=validateProspect(rawCandidate);
  if(!checked.ok)continue;
  const p=checked.value;
  // Global duplicates in the prospect table are still handled by its UNIQUE
  // email and idempotency keys, not by importing the submitted count.
  const digest=await sha256([p.organization_name.toLowerCase(),
   p.source_url,p.state||"",p.contact_email||""].join("|"));
  const key="private-transfer-research:"+digest;
  if(seen.has(key))continue;
  seen.add(key);
  statements.push(env.DB.prepare("INSERT OR IGNORE INTO acquisition_prospects "+
   "(id,organization_name,contact_name,contact_email,contact_role,website_url,sector,state,postcode,"+
   "source_type,source_url,source_checked_at,verified_facts,hypotheses,contact_basis,contact_evidence,"+
   "contact_basis_checked_at,contact_address_source_url,contact_expectation_evidence,campaign_id,status,"+
   "contact_suppressed,qualification_score,idempotency_key,created_by) "+
   "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'none','',NULL,NULL,'',NULL,'researched',?,?,?,?)")
   .bind("intake-research-"+digest.slice(0,32),
    p.organization_name,p.contact_name,p.contact_email,p.contact_role,p.website_url,
    p.sector,p.state,p.postcode,p.source_type,p.source_url,p.source_checked_at,
    p.verified_facts,p.hypotheses,Number(prospect.contact_suppressed)?1:0,0,
    key,"system:internal-private-transfer"));
 }
 return statements;
}
async function stage(env,v,messageId,bytes,policy){
 const previous=await env.DB.prepare("SELECT transfer_id,sha256 FROM ewm_internal_transfer_receipts WHERE transfer_id=? OR message_id=? LIMIT 1")
  .bind(v.transfer_id,messageId).first();
 if(previous)return {state:"duplicate",safe_reason:"already_recorded"};
 let storageKey=null,heldPayload=null,state="held";
 if(v.storage==="r2"||v.storage==="r2_archive"){
  if(!env.EWM_MEDIA)return {state:"held_unconfigured",safe_reason:"worker_media_binding_missing"};
  const archive=v.kind==="library_archive"?policy?.exactTrustedArchive(v):null;
  if(v.kind==="library_archive"&&!archive)return {state:"blocked",safe_reason:"archive_not_trusted"};
  const suffix=archive?"zip":v.kind==="social_video"?"mp4":v.filename.toLowerCase().endsWith(".png")?"png":"jpg";
  storageKey=archive?"library/"+archive.category+"/archives/"+v.sha256+".zip":
   v.kind==="social_video"?"studio/"+v.sha256+".mp4":"studio/artwork/"+v.sha256+"."+suffix;
  const existing=await env.EWM_MEDIA.head(storageKey);
  if(existing){
   if(existing.size!==bytes.length||existing.customMetadata?.sha256!==v.sha256||
      existing.customMetadata?.source_id!==v.source_id)
    return {state:"blocked",safe_reason:"r2_conflicting_original"};
  }else{
   const metadata={source_id:v.source_id,sha256:v.sha256,
    source_kind:archive?"verified_private_library_archive":v.kind==="social_video"?"verified_studio_video":"verified_studio_artwork",state:"held"};
   await env.EWM_MEDIA.put(storageKey,bytes.buffer,{httpMetadata:{
    contentType:archive?"application/zip":v.kind==="social_video"?"video/mp4":suffix==="png"?"image/png":"image/jpeg",
    cacheControl:"private, no-store",contentDisposition:"inline"
   },customMetadata:metadata});
   const proof=await env.EWM_MEDIA.head(storageKey);
   if(!proof||proof.size!==bytes.length||proof.customMetadata?.sha256!==v.sha256)
    return {state:"held_unconfirmed",safe_reason:"r2_readback_missing"};
  }
  state="verified_private";
 }else{
  heldPayload=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  // Structured data arriving by email is UNTRUSTED even from the expected
  // From header. Never write into prospects, campaigns, customer records or
  // approved social drafts from this transport alone.
  state="held";
 }
 const receipt=env.DB.prepare("INSERT OR IGNORE INTO ewm_internal_transfer_receipts "+
  "(transfer_id,message_id,kind,source_id,filename,sha256,byte_size,state,storage_key,held_payload,reason) "+
  "VALUES (?,?,?,?,?,?,?,?,?,?,?)")
  .bind(v.transfer_id,messageId,v.kind,v.source_id||null,v.filename,
    v.sha256,bytes.length,state,storageKey,heldPayload,
    state==="verified_private"?(v.kind==="library_archive"?"original_archive_verified_private_no_import":"original_verified_private"):
     v.kind==="national_prospect_research"?"research_only_no_contact_basis":
     "requires_normal_workflow_validation");
 if(v.kind==="national_prospect_research"){
  const research=await researchOnlyStatements(env,heldPayload,v.transfer_id);
  if(!research)return {state:"blocked",safe_reason:"research_schema_or_table_not_ready"};
  // One atomic batch: receipt + all valid research-only records. Never
  // create a campaign, first-contact draft or delivery from imported data.
  await env.DB.batch([receipt,...research]);
  return {state:"held",safe_reason:"research_only_no_email_send",attempted_research_rows:research.length};
 }
 const r=await receipt.run();
 return {state:Number(r.meta?.changes||0)===1?state:"duplicate",
  safe_reason:"no_customer_or_public_action",bytes:bytes.length};
}
export async function processInternalTransferMessages(env,messages,token,transport=fetch){
 if(!env?.DB?.prepare)return {status:"database_unavailable",matched:0,stored:0,held:0,blocked:0};
 if(env.EWM_WORKER_PREVIEW==="isolated"||env.EWM_WORKER_PREVIEW==="true")
  return {status:"preview_disabled",matched:0,stored:0,held:0,blocked:0};
 const candidates=(messages||[]).slice(0,100).map(m=>({
  message:m,classification:classifyInternalTransfer(m,decodeBody(m))
 })).filter(x=>x.message?.message_id&&
  (x.classification.ok||(!x.classification.ignore&&SUBJECT.test(String(x.message.subject||"")))));
 if(!candidates.length)return {status:"no_internal_transfers",matched:0,stored:0,held:0,blocked:0};
 await ensureLedger(env.DB);
 // Never let three already-received emails consume all three intake slots.
 // A failed download is retried conservatively; newer messages keep moving.
 const selected=[];let alreadyRecorded=0,retryDeferred=0;
 for(const item of candidates){
  const id=String(item.message.message_id);
  const previous=await env.DB.prepare(
   "SELECT transfer_id FROM ewm_internal_transfer_receipts WHERE message_id=? OR transfer_id=? LIMIT 1")
   .bind(id,item.classification.ok?item.classification.transfer_id:"").first();
  if(previous){alreadyRecorded++;continue}
  const failure=await env.DB.prepare(
   "SELECT occurrences,last_seen_at FROM ewm_internal_transfer_errors WHERE message_id=? LIMIT 1")
   .bind(id).first();
  if(failure){
   const raw=String(failure.last_seen_at||"");
   const date=Date.parse(raw.includes("T")?raw:raw.replace(" ","T")+"Z");
   const times=Math.max(1,Math.min(4,Number(failure.occurrences)||1));
   const backoff=15*60_000*Math.pow(2,times-1);
   if(Number.isFinite(date)&&date+backoff>Date.now()){retryDeferred++;continue}
  }
  selected.push(item);
  if(selected.length>=3)break;
 }
 if(!selected.length)return {status:"no_new_internal_transfers",matched:0,
  stored:0,held:0,blocked:0,already_recorded:alreadyRecorded,retry_deferred:retryDeferred};
 let stored=0,held=0,blocked=0,protectedCatalogueDeferred=0;
 let policyPromise;
 for(const {message,classification:v}of selected){
  if(!v.ok){
   blocked++;await saveSafeFailure(env.DB,message.message_id,v.reason||"invalid_envelope");continue;
  }
  try{
   let policy=null;
   if(["social_video","social_artwork","library_archive"].includes(v.kind)){
    policy=await (policyPromise??=loadPrivateStudioPolicy(env.EWM_MEDIA));
    if(!policy){held++;protectedCatalogueDeferred++;continue;}
   }
   const retrieved=await downloadAttachment(env,token,message.message_id,v,transport);
   if(!retrieved.ok){
    blocked++;await saveSafeFailure(env.DB,message.message_id,retrieved.reason||"download_failed");continue;
   }
   const bytes=retrieved.bytes;
   const bad=validateDownloadedBytes(v,bytes,policy);
   if(bad||await hashBytes(bytes)!==v.sha256){
    blocked++;await saveSafeFailure(env.DB,message.message_id,bad||"original_hash_mismatch");continue;
   }
   const status=await stage(env,v,message.message_id,bytes,policy);
   if(status.state==="verified_private")stored++;
   else if(status.state==="held"||status.state.startsWith("held_")){
    held++;
    if(status.state!=="held")await saveSafeFailure(env.DB,message.message_id,status.safe_reason||"storage_unavailable");
   }else if(status.state!=="duplicate"){
    blocked++;await saveSafeFailure(env.DB,message.message_id,status.safe_reason||"storage_rejected");
   }
  }catch(error){
   blocked++;
   const msg=error instanceof Error?error.message:"internal_transfer_error";
   await saveSafeFailure(env.DB,message.message_id,/^[a-z0-9_-]{4,100}$/i.test(msg)?msg:"internal_transfer_error");
  }
 }
 return {status:"source_verified_intake_only",matched:selected.length,stored,held,blocked,
  already_recorded:alreadyRecorded,retry_deferred:retryDeferred,
  protected_catalogue_deferred:protectedCatalogueDeferred,
  customer_emails_sent:0,prospects_contact_ready_added:0,posts_published:0,assessments_sent:0};
}
function decodeBody(message){
 const original=String(message?.body_plain_text||message?.body_preview||"");
 if(original.startsWith("{"))return original.slice(0,65536);
 try{
  const txt=atob(original.replace(/-/g,"+").replace(/_/g,"/"));
  return new TextDecoder().decode(Uint8Array.from(txt,c=>c.charCodeAt(0))).slice(0,65536);
 }catch{return original.slice(0,65536)}
}
