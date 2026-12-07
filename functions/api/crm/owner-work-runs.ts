// Owner-only recurring reminders for manually started social and video Work tasks.
// These are planner reminders, not provider schedules or evidence of publication.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket};
const PREFIX="owner/work-task-runs/v1/";
const START_DAY="2026-11-16";
const DATE=/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
const ID=/^(social|video):(20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01]))$/;
const HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:HEADERS});
const auth=async(req:Request,env:E)=>isOwnerApplicationHost(new URL(req.url).hostname)&&!!(await requireOwner(req,env));
const validDate=(day:string)=>DATE.test(day)&&!Number.isNaN(Date.parse(day+"T12:00:00Z"))&&new Date(day+"T12:00:00Z").toISOString().slice(0,10)===day;
const melbourneDay=()=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day;
};
const dayNumber=(day:string)=>new Date(day+"T12:00:00Z").getUTCDay();
const dayDistance=(from:string,to:string)=>(Date.parse(to+"T12:00:00Z")-Date.parse(from+"T12:00:00Z"))/86400000;
const TASKS={
 social:{title:"Make and schedule a social post",action_label:"Open social posting job",days:[1,3,5],minutes:60,
  chat_url:"https://chatgpt.com/c/6af46375-3f88-83ec-a487-d956975097e0",
  detail:"Open this CRM job. Copy its production prompt into the existing ChatGPT Work task. Schedule the finished post yourself on each listed platform, tick each confirmation, then click Complete."},
 video:{title:"Make and schedule a video",action_label:"Open video posting job",days:[2,4],minutes:60,
  chat_url:"https://chatgpt.com/c/6af4649c-4c78-83ec-8cf7-b66ded19c554",
  detail:"Open this CRM job. Copy its production prompt into the existing ChatGPT Work task. Schedule the finished video yourself on each listed platform, tick each confirmation, then click Complete."}
};
const key=(kind:string,day:string)=>PREFIX+kind+"/"+day+".json";
const scheduled=(kind:"social"|"video",day:string)=>validDate(day)&&day>=START_DAY&&TASKS[kind].days.includes(dayNumber(day));
const taskRecord=(kind:"social"|"video",day:string,status:"open"|"owner_reported_complete")=>({
 id:kind+":"+day,kind,day,time:"09:30",minutes:TASKS[kind].minutes,
 title:TASKS[kind].title,action_label:TASKS[kind].action_label,
 chat_url:TASKS[kind].chat_url,detail:TASKS[kind].detail,status
});
const nextDay=(day:string)=>new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({error:"Private planner storage is unavailable."},503);
 const url=new URL(request.url),today=melbourneDay(),day=url.searchParams.get("day")||today;
 if(!validDate(day)||day!==today)return json({error:"Choose the current Melbourne planner day."},400);
 if(day<START_DAY)return json({ok:true,day,runs:[],note:"Manual production jobs start on Monday 16 November."});
 try{
  const completed=new Set<string>();let cursor:string|undefined,partial=false;
  for(let page=0;page<8;page++){
   const batch=await env.EWM_MEDIA.list({prefix:PREFIX,limit:500,include:["customMetadata"],...(cursor?{cursor}:{})});
   for(const object of batch.objects){
    const m=object.customMetadata||{},kind=String(m.kind||""),date=String(m.day||""),id=String(m.id||"");
    if(m.schema==="ewm-owner-work-run-v1"&&m.status==="owner_reported_complete"&&
      (kind==="social"||kind==="video")&&validDate(date)&&id===kind+":"+date&&scheduled(kind,date))completed.add(id);
   }
   if(!batch.truncated){cursor=undefined;break;}
   if(!batch.cursor){partial=true;break;}
   cursor=batch.cursor;if(page===7)partial=true;
  }
  if(partial)return json({error:"Work task completion history is incomplete; refresh later to avoid duplicate reminders."},503);
  const runs:any[]=[];let date=START_DAY;
  while(date<=day){
   for(const kind of ["social","video"] as const){
    const id=kind+":"+date;
    if(!scheduled(kind,date)||completed.has(id))continue;
    const run=taskRecord(kind,date,"open") as any;
    if(date<day)run.detail="Unfinished from "+date+" · "+run.detail;
    runs.push(run);
   }
   date=nextDay(date);
  }
  return json({ok:true,day,runs,note:"Planner completion is owner-reported. Native platform records remain the source of posting status."});
 }catch{return json({error:"Could not read the Work task planner record."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return json({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)
  return json({error:"Use your signed-in CRM page."},403);
 return json({error:"Open the posting job from Today. Only its per-platform scheduling checkboxes and Complete button can finish a production job."},409);
};