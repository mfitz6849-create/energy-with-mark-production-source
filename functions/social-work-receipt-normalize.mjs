// Accept both the CRM's receipt template and the real Work receipt format.
// No acceptance here counts as independent provider confirmation.
const SUPPORTED=["ewm-social-work-receipts-v1","energy-with-mark-publishing-receipts-v1"];
const PROVIDERS=new Set(["metricool","buffer","socialchamp","native"]);
const OUTCOMES=new Set(["scheduled","published","held","failed"]);
const allowedDomains={
 metricool:["metricool.com"],buffer:["buffer.com"],socialchamp:["socialchamp.com","socialchamp.io"],
 native:["facebook.com","instagram.com","youtube.com","youtu.be","tiktok.com","linkedin.com","meta.com"]
};
export const validIso=(value)=>typeof value==="string"&&value.length<48&&
 /^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value));
// Social Champ's Work receipt sometimes contains only the common queue link.
// Match that exact trusted URL independently of runtime URL parsing; it is
// useful provisional evidence, not an individual provider-post receipt.
const SOCIAL_CHAMP_QUEUE=/^https:\/\/app\.socialchamp\.(?:com|io)\/publish\/queue\/?$/i;
const knownSocialChampQueue=value=>typeof value==="string"&&SOCIAL_CHAMP_QUEUE.test(value.trim());
export function providerForUrl(value){
 if(knownSocialChampQueue(value))return "socialchamp";
 try {
  const u=new URL(value);
  if(u.protocol!=="https:"||u.username||u.password)return null;
  for(const [provider,domains] of Object.entries(allowedDomains))
   if(domains.some(d=>u.hostname.toLowerCase()===d||u.hostname.toLowerCase().endsWith("."+d)))return provider;
 }catch{}
 return null;
}
// Accept simple Melbourne wall-clock values and timezone-aware ISO times.
// Never discard a valid +11:00 AEDT offset supplied by ChatGPT Work.
function normaliseMelbourneLocal(value){
 if(typeof value!=="string")return null;
 if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value))return value;
 if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/i.test(value)){
  const actual=melbourneTime(value);
  return actual===value.slice(0,19)?actual:null;
 }
 return null;
}
export function normalizeWorkReceiptFile(body){
 const schema=String(body?.schema||"");
 if(!SUPPORTED.includes(schema))return {ok:false,error:"Receipt file schema '"+schema.slice(0,100)+
   "' is not supported. Upload the original WORK_RECEIPTS.json from ChatGPT Work; do not edit the file."};
 const old=schema===SUPPORTED[1],source=old?body.items:body.receipts;
 if(!Array.isArray(source)||source.length<1||source.length>12)
  return {ok:false,error:"Receipt file must have between 1 and 12 recorded items; found "+
   (Array.isArray(source)?source.length:"no "+(old?"items":"receipts")+" array")+"."};
 const batchId=String(body.batch_id||"");
 const normalized=source.map((entry,i)=>{
  const label="Receipt "+(i+1)+" ("+String(entry?.platform||"unknown")+")";
  // Work may supply the same Social Champ scheduling queue once per batch.
  // Trust it only after checking the actual URL against the provider allowlist.
  const url=String((old?(entry?.native_schedule_page_url||body?.native_schedule_page_url):entry?.provider_url)||"");
  const provider=old?providerForUrl(url):String(entry?.provider||"");
  const outcome=String(entry?.outcome||"");
  const localRaw=old?String(entry?.scheduled_melbourne_date_time||""):null;
  const local=old?normaliseMelbourneLocal(localRaw):null;
  const checkedAt=old?entry?.verification_time_utc||body?.verification_time_utc:entry?.checked_at;
  if(!OUTCOMES.has(outcome))return {error:label+": unsupported outcome '"+outcome+"'."};
  if(!validIso(checkedAt))return {error:label+": missing or invalid verification time."};
  const confirmedHost=providerForUrl(url);
  if(["scheduled","published"].includes(outcome)&&(!PROVIDERS.has(provider)||confirmedHost!==provider))
   return {error:label+": schedule URL could not be matched to the selected provider. Expected a genuine Metricool, Buffer, Social Champ or native HTTPS schedule page. Detected provider: "+(confirmedHost||"unknown")+"; submitted provider: "+(provider||"unknown")+"."};
  if(old&&["scheduled","published"].includes(outcome)&&!local)
   return {error:label+": Melbourne scheduling time is invalid or its timezone offset does not match Melbourne. Keep the real time in ISO format."};
  // Cross-check the scheduler's UTC time if Work supplied it. This catches
  // accidental 11-hour offsets before the receipt can hide a scheduling job.
  if(old&&["scheduled","published"].includes(outcome)&&entry?.scheduled_provider_date_time_utc){
   const utc=String(entry.scheduled_provider_date_time_utc);
   if(!validIso(utc)||!/Z$/i.test(utc)||melbourneTime(utc)!==local)
    return {error:label+": provider UTC scheduling time disagrees with the stated Melbourne time."};
  }
  const result={
   batch_id:entry?.batch_id||batchId,item_id:entry?.item_id,
   item_sha256:entry?.item_sha256,action_key:entry?.action_key,
   platform:entry?.platform,provider:provider||null,
   provider_post_id:entry?.provider_post_id||null,
   provider_url:url||null,outcome,
   scheduled_at:old?null:entry?.scheduled_at||null,
   scheduled_melbourne_date_time:local,
   checked_at:checkedAt,
   source_asset_sha256:old?entry?.asset_sha256_verified||null:null,
   reason:entry?.reason||null
  };
  // Missing provider IDs are expected when Social Champ exposes only its
  // queue. Such a scheduled item remains provisional and cannot be marked
  // independently verified or published.
  if(outcome==="published"&&!result.provider_post_id)
   return {error:label+": a published post requires its individual post ID; choose scheduled if only the scheduler queue is visible."};
  return {value:result};
 });
 const bad=normalized.find(x=>x.error);
 if(bad)return {ok:false,error:bad.error};
 return {ok:true,receipts:normalized.map(x=>x.value),source_schema:schema};
}
export function melbourneTime(value){
 if(!validIso(value))return null;
 const parts=new Intl.DateTimeFormat("en-GB",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
 }).formatToParts(new Date(value));
 const data=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return data.year+"-"+data.month+"-"+data.day+"T"+data.hour+":"+data.minute+":"+data.second;
}
export function validateReceiptSchedule(receipt,approved){
 if(!["scheduled","published"].includes(receipt.outcome))return {ok:true};
 const expected=melbourneTime(approved.publish_at);
 if(!expected)return {ok:false,error:"Approved scheduled time is invalid."};
 if(receipt.scheduled_melbourne_date_time){
  if(receipt.scheduled_melbourne_date_time!==expected)
   return {ok:false,error:"The time reported by Work ("+receipt.scheduled_melbourne_date_time+
    " Melbourne) differs from the approved time ("+expected+"). No receipt saved."};
  return {ok:true,approved_at:approved.publish_at};
 }
 if(!validIso(receipt.scheduled_at)||!/([zZ]|[+-]\d\d:\d\d)$/.test(receipt.scheduled_at))
  return {ok:false,error:"A scheduled receipt requires a Melbourne time with timezone or a scheduled_melbourne_date_time."};
 if(Math.abs(Date.parse(receipt.scheduled_at)-Date.parse(approved.publish_at))>61000)
  return {ok:false,error:"Reported scheduling time does not match the approved post time."};
 return {ok:true,approved_at:approved.publish_at};
}
