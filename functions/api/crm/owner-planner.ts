// Private, lightweight owner-only personal planner. Does not change provider, calendar, or CRM customer records.
// Each task is its own R2 object; no D1 migration, no background writes and no inferred completion.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
type E=Env&{EWM_MEDIA?:R2Bucket};
const PREFIX="owner/personal-planner/v1/";
const DATE=/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
const TIME=/^(0[6-9]|1\d|2[0-2]):[0-5]\d$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const auth=async(req:Request,env:E)=>isOwnerApplicationHost(new URL(req.url).hostname)&&!!(await requireOwner(req,env));
const dateIsValid=(day:string)=>DATE.test(day)&&!Number.isNaN(Date.parse(day+"T12:00:00Z"))&&new Date(day+"T12:00:00Z").toISOString().slice(0,10)===day;
const dayMelbourne=()=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day;
};
type Task={schema:string;id:string;title:string;day:string;time:string;minutes:number;status:"open"|"owner_reported_complete";created_at:string;updated_at:string;completed_at?:string;note?:string;};
const key=(id:string)=>PREFIX+id+".json";
const asPublic=(o:Task)=>({id:o.id,title:o.title,day:o.day,time:o.time,minutes:o.minutes,status:o.status,updated_at:o.updated_at});
const meta=(o:Task)=>({id:o.id,title:o.title,day:o.day,time:o.time,minutes:String(o.minutes),status:o.status,updated_at:o.updated_at});
const persist=async(env:E,task:Task,etag?:string)=>{
 const data=JSON.stringify(task);
 const options:any={httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},customMetadata:meta(task)};
 if(etag)options.onlyIf={etagMatches:etag};
 const written=await env.EWM_MEDIA!.put(key(task.id),data,options);
 if(!written)throw Error("task_write_conflict");
};
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({error:"Private personal task storage is unavailable."},503);
 try{
  // Page through bounded private task metadata so completed historical records
  // do not silently hide new owner tasks as the list grows.
  const objects:any[]=[];let cursor:string|undefined,partial=false;
  for(let page=0;page<8;page++){
   const batch=await env.EWM_MEDIA.list({prefix:PREFIX,limit:500,include:["customMetadata"],...(cursor?{cursor}:{})});
   objects.push(...batch.objects);
   if(!batch.truncated){cursor=undefined;break;}
   if(!batch.cursor){partial=true;break;}
   cursor=batch.cursor;
   if(page===7)partial=true;
  }
  const tasks=objects.map((entry:any)=>entry.customMetadata||{})
   .filter((m:any)=>UUID.test(String(m.id||""))&&typeof m.title==="string"&&dateIsValid(String(m.day||""))&&TIME.test(String(m.time||""))&&
    ["open","owner_reported_complete"].includes(m.status))
   .map((m:any)=>({id:m.id,title:m.title,day:m.day,time:m.time,
    minutes:Number(m.minutes)||30,status:m.status,updated_at:m.updated_at}));
  return json({ok:true,day:dayMelbourne(),tasks:tasks.sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time)),
   partial,note:"Manual personal tasks only; completion is owner-reported and does not confirm external actions."});
 }catch{return json({error:"Could not read personal tasks; no work was changed."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await auth(request,env))return json({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Use your signed-in CRM page."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))return json({error:"Expected JSON."},415);
 if(!env.EWM_MEDIA)return json({error:"Private task storage is unavailable."},503);
 if(Number(request.headers.get("content-length")||0)>2500)return json({error:"Task is too long."},413);
 try{
  const raw=await request.text();if(raw.length>2500)return json({error:"Task is too long."},413);
  const body=JSON.parse(raw) as Record<string,unknown>;
  if(body.action==="create"){
   const title=String(body.title||"").trim(),day=String(body.day||""),time=String(body.time||""),minutes=Number(body.minutes);
   if(title.length<3||title.length>140||/[\x00-\x1f\x7f]/.test(title)||!dateIsValid(day)||!TIME.test(time)||![15,30,45,60,90,120].includes(minutes))
    return json({error:"Enter a short task, a valid Melbourne date/time and a duration."},400);
   // Never permit vague 'task created' claims about provider or customer actions.
   const now=new Date().toISOString(),task:Task={schema:"ewm-owner-personal-task-v1",id:crypto.randomUUID(),title,day,time,
    minutes,status:"open",created_at:now,updated_at:now};
   await persist(env,task);
   return json({ok:true,task:asPublic(task),note:"Personal task saved. No calendar appointment was made."},201);
  }
  if(!["complete","postpone"].includes(String(body.action)))return json({error:"Unknown task action."},400);
  const id=String(body.id||"");if(!UUID.test(id))return json({error:"Invalid personal task."},400);
  const existing=await env.EWM_MEDIA.get(key(id));if(!existing)return json({error:"Personal task not found."},404);
  const previous=await existing.json<Task>();
  if(previous.schema!=="ewm-owner-personal-task-v1"||previous.id!==id)
   return json({error:"Task identity could not be verified."},409);
  if(previous.status==="owner_reported_complete")return json({ok:true,task:asPublic(previous),already_completed:true});
  const task:Task={...previous,updated_at:new Date().toISOString()};
  if(body.action==="complete"){
   if(body.confirmed!==true)return json({error:"Confirm only after you actually completed this personal task."},400);
   task.status="owner_reported_complete";task.completed_at=task.updated_at;
  }else{
   const day=String(body.day||""),time=String(body.time||"");
   if(!dateIsValid(day)||!TIME.test(time))return json({error:"Choose a valid new date and time."},400);
   task.day=day;task.time=time;
  }
  try{await persist(env,task,existing.etag)}catch(e){
   if(e instanceof Error&&e.message==="task_write_conflict")return json({error:"This task changed elsewhere. Refresh Today before trying again."},409);
   throw e;
  }
  return json({ok:true,task:asPublic(task),
   note:body.action==="complete"?"Marked done by you; no email, provider action or calendar booking was inferred.":"Task moved; no Google Calendar event was changed."});
 }catch{return json({error:"Task update was not saved. Refresh and try again."},503);}
};
