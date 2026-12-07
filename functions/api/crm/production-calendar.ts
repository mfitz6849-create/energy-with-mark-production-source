// One native CRM 30-day content planner. Owner-only; no public post, approval or email action.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {refreshNativeCalendar,weeksForCalendar,nextWeeklyJob,weekKey,weeklyState} from "../../production-calendar-engine.mjs";
type CalendarEnv=Env&{EWM_MEDIA?:R2Bucket};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{
 "cache-control":"private, no-store","x-content-type-options":"nosniff"}});
const owner=async(request:Request,env:CalendarEnv)=>
 isOwnerApplicationHost(new URL(request.url).hostname)&&!!(await requireOwner(request,env));
export const onRequestGet:PagesFunction<CalendarEnv>=async({request,env})=>{
 if(!await owner(request,env))return reply({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return reply({error:"Private calendar storage is not connected."},503);
 try{
  const checked=await refreshNativeCalendar(env,new Date()),month=checked.month;
  const kind=new URL(request.url).searchParams.get("kind");
  if(kind&&kind!=="social"&&kind!=="video")return reply({error:"Invalid content type."},400);
  const list=kind?month.placements.filter((x:any)=>x.kind===kind):month.placements;
  const weeks=weeksForCalendar(month);
  const job=await nextWeeklyJob(env.EWM_MEDIA,month,checked.checked_on);
  return reply({ok:true,schema:month.schema,period:{start:month.start,end:month.end,next_due:month.next_due},
   summary:month.summary,source:month.source,original_separate_planner_imported:false,
   placements:list,weeks,next_weekly_job:job,
   next_month_generated:checked.next_ready,current_calendar_created:checked.current_created,
   safety:month.safety,
   instruction:"Existing hourly producers read this private calendar directly through connected authorised Cloudflare storage. This page never posts or approves content."});
 }catch(error){
  console.error("Native calendar read error",error instanceof Error?error.message:"unknown");
  return reply({error:"The current calendar could not be loaded. Existing approvals and scheduled posts were not changed."},503);
 }
};
export const onRequestPost:PagesFunction<CalendarEnv>=async({request,env})=>{
 if(!await owner(request,env))return reply({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"Use the signed-in CRM page."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return reply({error:"Expected JSON."},415);
 if(!env.EWM_MEDIA)return reply({error:"Private calendar storage is not connected."},503);
 if(Number(request.headers.get("content-length")||0)>8000)return reply({error:"Request too large."},413);
 try{
  const raw=await request.text();if(raw.length>8000)return reply({error:"Request too large."},413);
  const input=JSON.parse(raw) as {action?:string;week_start?:string;route?:string;reference?:string;confirmed?:boolean};
  if(input.action!=="record_week_preparation"||input.confirmed!==true)return reply({error:"Only verified owner weekly preparation can be recorded here."},400);
  const routes=new Set(["metricool","buffer","socialchamp","native","manual","chatgpt_work"]);
  if(!routes.has(String(input.route)))return reply({error:"Choose the actual route used."},400);
  if(typeof input.reference!=="string"||input.reference.trim().length<12||input.reference.length>1000)
   return reply({error:"Describe the actual files and instructions prepared (at least 12 characters)."},400);
  const checked=await refreshNativeCalendar(env,new Date());
  const week=weeksForCalendar(checked.month).find(w=>w.start===input.week_start);
  if(!week)return reply({error:"The selected week is not part of the current calendar."},404);
  const previous=await weeklyState(env.EWM_MEDIA,week);
  if(previous.prepared_at)return reply({ok:true,already_recorded:true,preparation:previous,
   note:"Existing preparation preserved; no provider publication claimed."});
  const record={schema:"ewm-week-preparation-v1",week_start:week.start,week_end:week.end,
   route:input.route,reference:input.reference.trim(),prepared_at:new Date().toISOString(),
   provider_confirmation:false,claim:"Owner-reported preparation only; not scheduled or published"};
  await env.EWM_MEDIA.put(weekKey(week.start),JSON.stringify(record),{
   httpMetadata:{contentType:"application/json"},customMetadata:{visibility:"private-owner-only"}});
  return reply({ok:true,preparation:record,note:"Weekly preparation recorded. Provider receipts still belong to the existing approved Social workflow."});
 }catch{return reply({error:"Could not record weekly preparation. No publishing record was changed."},503);}
};
