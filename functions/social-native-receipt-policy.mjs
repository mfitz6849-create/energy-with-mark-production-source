// Validate real native provider receipts without consulting CRM approval state.
// A Work-reported platform confirmation is NOT independently verified publication.
const PLATFORMS=new Set(["facebook","instagram","tiktok","youtube","linkedin"]);
const STATES=new Set(["scheduled","published","failed"]);
const SHA=/^[a-f0-9]{64}$/;
const SAFE_ID=/^[A-Za-z0-9._:-]{1,200}$/;
const SAFE_TEXT=(v,max)=>typeof v==="string"&&v.length>0&&v.length<=max&&
 !/[\x00-\x08\x0b-\x1f\x7f]/.test(v);
const ALLOWED={
 meta:["business.facebook.com","facebook.com","instagram.com","meta.com"],
 youtube:["studio.youtube.com","youtube.com","youtu.be"],
 tiktok:["tiktok.com"],
 linkedin:["linkedin.com"],
 buffer:["buffer.com"],
 metricool:["metricool.com"],
 socialchamp:["socialchamp.io","socialchamp.com"],
 native:["facebook.com","instagram.com","youtube.com","youtu.be","tiktok.com","linkedin.com"]
};
export const nativeProvider=(v,platform)=>{
 const s=String(v||"").toLowerCase().trim();
 if(s.includes("meta")||s.includes("business suite"))return "meta";
 if(s.includes("youtube"))return "youtube";
 if(s.includes("tiktok"))return "tiktok";
 if(s.includes("linkedin"))return "linkedin";
 if(s.includes("buffer"))return "buffer";
 if(s.includes("metricool"))return "metricool";
 if(s.includes("social champ")||s.includes("socialchamp"))return "socialchamp";
 if(s==="native"&&PLATFORMS.has(platform))return "native";
 return null;
};
export const safeNativeProviderUrl=(v,provider)=>{
 if(v===null||v===undefined||v==="")return null;
 if(!SAFE_TEXT(v,1200))return false;
 try{
  const u=new URL(v);
  if(u.protocol!=="https:"||u.username||u.password||u.port)return false;
  return (ALLOWED[provider]||[]).some(host=>u.hostname===host||u.hostname.endsWith("."+host))?v:false;
 }catch{return false;}
};
const offsetIso=(v)=>typeof v==="string"&&v.length<=40&&
 /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&
 Number.isFinite(Date.parse(v));
const melbourneMatches=(v)=>{
 const dt=new Date(v);
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(dt);
 const get=x=>parts.find(y=>y.type===x)?.value;
 return [get("year"),get("month"),get("day")].join("-")+"T"+[get("hour"),get("minute")].join(":")===v.slice(0,16);
};
export function normalizeNativeReceiptFile(body){
 if(!body||typeof body!=="object"||
  !["energy_with_mark_direct_native_social_scheduling","ewm-native-schedule-receipts-v1"].includes(body.receipt_type||body.schema))
  return {ok:false,error:"Not a direct-native scheduling receipt. Use the original Work template or a Meta native receipt."};
 const arr=body.receipts;
 if(!Array.isArray(arr)||arr.length<1||arr.length>20)
  return {ok:false,error:"Provide 1–20 native scheduling receipts."};
 const media=body.source_media&&typeof body.source_media==="object"?body.source_media:{};
 const sharedSourceId=String(media.source_id||"");
 const sharedSha=String(media.sha256||"").toLowerCase();
 const seen=new Set(),records=[];
 for(const [index,item] of arr.entries()){
  const name="Native receipt "+(index+1);
  if(!item||typeof item!=="object")return {ok:false,error:name+" is missing."};
  const platform=String(item.platform||"").toLowerCase().trim();
  const provider=nativeProvider(item.provider||item.publication_route,platform);
  const status=String(item.status||item.outcome||"").toLowerCase();
  const accountId=String(item.account_id||"").trim();
  const postId=String(item.provider_post_id||item.provider_id||"").trim();
  const scheduledAt=String(item.scheduled_at||"");
  const checkedAt=String(item.verified_at_utc||body.evidence_checked_at_utc||item.checked_at||"");
  const sourceId=String(item.source_id||sharedSourceId||"").trim();
  const sha=String(item.source_sha256||sharedSha||"").toLowerCase();
  const caption=String(item.caption||item.body||"");
  const url=safeNativeProviderUrl(item.direct_url||item.provider_url||null,provider);
  const confirmation=String(item.provider_confirmation_text||item.native_planner_confirmation||"");
  if(!PLATFORMS.has(platform)||!provider||
   ((provider==="meta")&&!["facebook","instagram"].includes(platform))||
   !STATES.has(status)||!SAFE_ID.test(accountId)||!SAFE_ID.test(postId)||
   !offsetIso(scheduledAt)||!melbourneMatches(scheduledAt)||
   !offsetIso(checkedAt)||!SAFE_TEXT(sourceId,180)||
   (sha!==""&&!SHA.test(sha))||caption.length>5000||
   (confirmation&&confirmation.length>500)||url===false)
   return {ok:false,error:name+" has invalid account, provider, Melbourne time, media or confirmation details."};
  if(status==="published"&&!url)
   return {ok:false,error:name+" cannot be marked published without a real public platform URL."};
  // Treat even a supplied published URL as owner/Work reported; no independent verification.
  const key=[provider,platform,accountId,postId].join("|");
  if(seen.has(key))return {ok:false,error:"Duplicate provider post IDs in the same file."};
  seen.add(key);
  records.push({
   id:"native:"+key,provider,platform,account_id:accountId,provider_post_id:postId,
   source_id:sourceId,source_sha256:sha,caption,scheduled_at:scheduledAt,reported_state:status,
   provider_url:url,checked_at:checkedAt,confirmation,
   evidence_class:"work_reported_native_ui_unverified"
  });
 }
 return {ok:true,records};
}
export async function captionFingerprint(text){
 const bytes=new TextEncoder().encode(String(text||""));
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return [...digest].map(x=>x.toString(16).padStart(2,"0")).join("");
}
