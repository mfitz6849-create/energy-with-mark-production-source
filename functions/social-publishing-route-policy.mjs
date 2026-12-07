// Source-of-truth advisory routing for already owner-approved, immutable social items.
// No provider writes, quota fabrication, re-timing of signed manifests or browser automation.
export const METRICOOL_FREE_MONTHLY_POSTS=20;
export const METRICOOL_PLANNING_CAP=18; // reserve two of the twenty for exceptions
export const SNAPSHOT_OBSERVED_ON="2026-11-01";
export const SNAPSHOT_EXPIRY_ON="2026-11-08";
export const MELBOURNE_ZONE="Australia/Melbourne";
// From Metricool-connected brand 7085066 best-time readback for 2–8 November.
// Indicative local hours only, not evidence of increased engagement or future trends.
export const PLATFORM_WINDOWS=Object.freeze({
 facebook:[10,12],instagram:[12,17,18],tiktok:[10,18,12],youtube:[16,15]
});
const PLATFORMS=new Set(Object.keys(PLATFORM_WINDOWS));
const HEX=/^[a-f0-9]{64}$/i;
const localPart=(date,kind)=>new Intl.DateTimeFormat("en-CA",{
 timeZone:MELBOURNE_ZONE,year:"numeric",month:"2-digit",day:"2-digit",
 ...(kind==="day"?{}:{hour:"2-digit",hourCycle:"h23"})
}).formatToParts(date).reduce((o,x)=>(o[x.type]=x.value,o),{});
const monthOf=date=>{const p=localPart(date,"day");return p.year+"-"+p.month;};
const dayOf=date=>{const p=localPart(date,"day");return p.year+"-"+p.month+"-"+p.day;};
function validItem(x,now){
 const when=new Date(x?.publish_at);
 const inFuture=Number.isFinite(when.getTime())&&when.getTime()>=now.getTime()+20*60_000;
 const inRange=inFuture&&when.getTime()<=now.getTime()+90*86400000;
 const sha=String(x?.action_key||"");
 return PLATFORMS.has(x?.platform)&&HEX.test(sha)&&
  typeof x?.account_id==="string"&&x.account_id.length>1&&
  typeof x?.asset_url==="string"&&x.asset_url.startsWith("https://")&&
  inRange;
}
export function routeApprovedPostItems(items,{now=new Date(),capacity=METRICOOL_PLANNING_CAP}={}){
 if(!Array.isArray(items)||items.length>400)throw Error("Invalid bounded social posting queue");
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("Invalid current date");
 if(!Number.isInteger(capacity)||capacity<0||capacity>METRICOOL_FREE_MONTHLY_POSTS)throw Error("Invalid provider allowance");
 const seen=new Set(),counts=new Map(),perDayPlatform=new Set();
 const ordered=[...items].sort((a,b)=>String(a.publish_at||"").localeCompare(String(b.publish_at||"")));
 const result=[];
 for(const item of ordered){
  const date=new Date(item.publish_at),stamp=validItem(item,now)?dayOf(date):null,
    month=stamp?.slice(0,7)||null;
  let state="held",reason="";
  if(!validItem(item,now))reason="Account, media link, exact action or future time needs review";
  else if(seen.has(item.action_key))reason="Same approved action already listed";
  else if(perDayPlatform.has(stamp+"|"+item.platform))reason="Already planning another post to this platform today";
  else {
   seen.add(item.action_key);perDayPlatform.add(stamp+"|"+item.platform);
   const used=counts.get(month)||0;
   if(used<capacity){state="metricool_check";counts.set(month,used+1);}
   else state="chrome_direct_candidate";
   reason=state==="metricool_check"?
    "Provisional allocation; verify actual published counter in Metricool before scheduling":
    "Free-plan planning reserve reached; direct platform browser run needs active Work/Chrome access";
  }
  const t=Number.isFinite(date.getTime())?date.toISOString():null;
  result.push({
   batch_id:String(item.batch_id||""),item_id:String(item.item_id||""),
   action_key:String(item.action_key||""),platform:String(item.platform||""),
   account_id:String(item.account_id||""),publish_at:t,
   local_date:stamp,month,route:state,reason,
   original_time_preserved:true,
   provider_receipt_verified:false
  });
 }
 return {
  schema:"ewm-social-publishing-route-plan-v1",
  metricool_monthly_limit:METRICOOL_FREE_MONTHLY_POSTS,
  provisional_reservation_limit:capacity,
  actual_metricool_usage_verified:false,
  timezone:MELBOURNE_ZONE,
  status:"advisory_requires_provider_readback",
  counts:{metricool_check:result.filter(x=>x.route==="metricool_check").length,
   chrome_direct_candidate:result.filter(x=>x.route==="chrome_direct_candidate").length,
   held:result.filter(x=>x.route==="held").length},
  items:result,
  note:"Each platform post consumes one monthly Metricool slot when actually published. These are provisional candidates; Work/Chrome runs require a signed-in browser session, exact approved media and provider readback. No scheduling or posting occurred."
 };
}
export function suggestPostingWindows({platform,now=new Date(),occupiedDays=[]}={}){
 if(!PLATFORMS.has(platform))return [];
 const good=new Date(SNAPSHOT_EXPIRY_ON+"T23:59:59+11:00");
 const trusted=now.getTime()<=good.getTime();
 const hours=PLATFORM_WINDOWS[platform];
 const result=[];
 const busy=new Set(occupiedDays);
 for(let delta=1;delta<=14&&result.length<4;delta++){
  // Date enumeration in Melbourne calendar: midday UTC avoids crossing days.
  const local=new Intl.DateTimeFormat("en-CA",{timeZone:MELBOURNE_ZONE,
   year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const base=new Date(local+"T12:00:00Z");
  base.setUTCDate(base.getUTCDate()+delta);
  const day=base.toISOString().slice(0,10);
  const weekday=base.getUTCDay();
  if(busy.has(day)||weekday===0)continue;
  const hr=hours[(result.length+delta)%hours.length];
  result.push({local_day:day,local_hour:hr,
   source:trusted?"Metricool timing snapshot 2026-11-01":"conservative editorial fallback — refresh analytics",
   approved:false,requires_new_manifest:true});
 }
 return result;
}
