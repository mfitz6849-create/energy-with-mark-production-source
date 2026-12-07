import {isOwnerApplicationHost,requireOwner,type Env} from "../../../_auth";
import {getCalendarAccessToken} from "./_oauth.js";
import {melbourneTodayRange,summarizeCalendarEvents} from "../../../calendar-events-policy.mjs";

const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
type CalEvent={start:string;end:string;category:string;all_day:boolean};
function validBusy(items:unknown):CalEvent[]{
 if(!Array.isArray(items))return [];
 return items.flatMap((item:unknown)=>{
  const entry=item as {start?:unknown;end?:unknown};
  if(typeof entry?.start!=="string"||typeof entry?.end!=="string")return [];
  const a=Date.parse(entry.start),b=Date.parse(entry.end);
  return Number.isFinite(a)&&Number.isFinite(b)&&b>a?[{start:new Date(a).toISOString(),end:new Date(b).toISOString(),category:"fixed_commitment",all_day:false}]:[];
 });
}
async function busyFromGoogle(token:string,start:string,end:string):Promise<CalEvent[]>{
 const result=await fetch("https://www.googleapis.com/calendar/v3/freeBusy",{
  method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},
  body:JSON.stringify({timeMin:start,timeMax:end,timeZone:"Australia/Melbourne",items:[{id:"primary"}]})
 });
 const response=await result.json().catch(()=>null) as {calendars?:{primary?:{busy?:unknown;errors?:unknown[]}}}|null;
 const primary=response?.calendars?.primary;
 if(!result.ok||!primary||!Array.isArray(primary.busy)||(Array.isArray(primary.errors)&&primary.errors.length))
  throw new Error("calendar_provider_unavailable");
 return validBusy(primary.busy);
}
async function readEventList(token:string,start:string,end:string):Promise<CalEvent[]|null>{
 const params=new URLSearchParams({timeMin:start,timeMax:end,timeZone:"Australia/Melbourne",
  singleEvents:"true",orderBy:"startTime",maxResults:"100",
  fields:"items(start,end,status,summary,eventType),nextPageToken"});
 const response=await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?"+params.toString(),
  {headers:{authorization:"Bearer "+token,accept:"application/json"}});
 if(!response.ok)return null;
 const payload=await response.json().catch(()=>null) as {items?:unknown[];nextPageToken?:string}|null;
 if(!Array.isArray(payload?.items))return null;
 // A truncated day must not be described as complete.
 if(payload.nextPageToken)throw new Error("calendar_events_truncated");
 return summarizeCalendarEvents(payload.items);
}
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 const url=new URL(request.url);
 const owner=isOwnerApplicationHost(url.hostname)?await requireOwner(request,env):null;
 if(!owner)return json({error:"Owner access required."},401);
 try{
  const requested=url.searchParams.get("day");
  const today=melbourneTodayRange(new Date()).date;
  const current=new Date(today+"T12:00:00Z");
  const chosen=requested?new Date(requested+"T12:00:00Z"):current;
  const days=(chosen.getTime()-current.getTime())/86400000;
  if(requested&&(!/^\d{4}-\d{2}-\d{2}$/.test(requested)||
    !Number.isFinite(days)||days<0||days>7||chosen.toISOString().slice(0,10)!==requested))
    return json({error:"Choose a valid day within the next week."},400);
  const range=melbourneTodayRange(chosen);
  const calendar=await getCalendarAccessToken(env);
  const canReadEvents=calendar.scopes.includes("https://www.googleapis.com/auth/calendar.events.owned");
  let events:CalEvent[]|null=null;
  if(canReadEvents)events=await readEventList(calendar.accessToken,range.start,range.end);
  const mode=events?"events":"busy_only";
  if(!events)events=await busyFromGoogle(calendar.accessToken,range.start,range.end);
  // Include private time blocks without leaking labels or notes.
  const rows=await env.DB.prepare(
   "SELECT starts_at,ends_at FROM owner_unavailability_blocks WHERE created_by=? AND status='active' AND datetime(starts_at)<datetime(?) AND datetime(ends_at)>datetime(?) ORDER BY starts_at LIMIT 100")
   .bind(owner.email,range.end,range.start).all<{starts_at:string;ends_at:string}>();
  if((rows.results??[]).length>=100)throw new Error("private_blocks_truncated");
  const blocked=validBusy((rows.results??[]).map(x=>({start:x.starts_at,end:x.ends_at})))
   .map(item=>({...item,category:"owner_absence"}));
  const result=[...events,...blocked].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  return json({date:range.date,time_zone:"Australia/Melbourne",mode,events:result,source_verified:true,
   note:mode==="busy_only"?"Google Calendar busy periods verified; event details are not available.":"Google Calendar events verified. Private blocks included."});
 }catch(error){
  const known=["calendar_not_configured","calendar_not_connected","calendar_owner_mismatch",
   "reauthorization_required","calendar_read_scope_missing","calendar_events_truncated","private_blocks_truncated"];
  const code=error instanceof Error&&known.includes(error.message)?error.message:"calendar_events_unavailable";
  const status=["calendar_not_configured","calendar_not_connected","calendar_owner_mismatch","calendar_read_scope_missing"].includes(code)?409:503;
  return json({error:code},status);
 }
};
