// Owner-only manual social production: real checkbox records, never platform API actions.
import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {periodFor,loadOrCreateMonth,melbourneDay,addDays} from "../../production-calendar-engine.mjs";
import {MANUAL_START,recordKey,parseRunId,listRunIds,buildJob,isValidDay,VALID_TIME} from "../../manual-social-job-engine.mjs";
type E=Env&{EWM_MEDIA?:R2Bucket};
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
const owner=async(request:Request,env:E)=>isOwnerApplicationHost(new URL(request.url).hostname)&&!!(await requireOwner(request,env));
const v1Key=(kind:string,day:string)=>"owner/work-task-runs/v1/"+kind+"/"+day+".json";
async function getRecord(bucket:R2Bucket,id:string){
 const obj=await bucket.get(recordKey(id));
 if(!obj)return null;
 const result=await obj.json<any>();
 if(result?.schema!=="ewm-manual-social-job-v1"||result?.id!==id)throw Error("Stored production job is incompatible.");
 return result;
}
async function saveRecord(bucket:R2Bucket,record:any){
 await bucket.put(recordKey(record.id),JSON.stringify(record),{
  httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},
  customMetadata:{schema:record.schema,id:record.id,kind:record.kind,day:record.day,
   status:record.status,updated_at:record.updated_at}
 });
}
async function markTodayComplete(bucket:R2Bucket,id:string,kind:string,day:string,at:string){
 const legacy={schema:"ewm-owner-work-run-v1",id,kind,day,status:"owner_reported_complete",
  completed_at:at,evidence:"manual_social_job_all_platforms_owner_confirmed"};
 await bucket.put(v1Key(kind,day),JSON.stringify(legacy),{
  httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},
  customMetadata:{schema:legacy.schema,id,kind,day,status:legacy.status,completed_at:at}
 });
}
async function jobFor(env:E,id:string){
 const parsed=parseRunId(id);
 if(!parsed)throw Error("This is not a valid calendar production job.");
 const period=periodFor(parsed.day),loaded=await loadOrCreateMonth(env.EWM_MEDIA!,period.start);
 const record=await getRecord(env.EWM_MEDIA!,id);
 const job=buildJob(parsed.kind,parsed.day,loaded.month,record);
 if(job.status!=="completed"&&job.platforms.some((x:any)=>x.scheduled))job.status="partially_scheduled";
 return {parsed,record,job};
}
export const onRequestGet:PagesFunction<E>=async({request,env})=>{
 if(!await owner(request,env))return json({error:"Owner sign-in required."},401);
 if(!env.EWM_MEDIA)return json({error:"Private content storage is unavailable."},503);
 const url=new URL(request.url),id=url.searchParams.get("id");
 try{
  if(id){
   const {job}=await jobFor(env,id);
   return json({ok:true,job,source:"existing CRM editorial calendar",provider_verified:false});
  }
  const today=melbourneDay(),from=url.searchParams.get("from")||today,
   to=url.searchParams.get("to")||addDays(from,29);
  if(!isValidDay(from)||!isValidDay(to)||from>to||to>addDays(from,35))
   return json({error:"Choose a calendar range up to 36 days."},400);
  const first=from<MANUAL_START?MANUAL_START:from;
  const ids=first>to?[]:listRunIds(first,to),jobs=[];
  for(const jobId of ids){
   const {job}=await jobFor(env,jobId);
   jobs.push({id:job.id,day:job.day,kind:job.kind,title:job.title,
    audience:job.audience,status:job.status,platforms:job.platforms.map((x:any)=>({
     platform:x.platform,label:x.label,format:x.format,local_date:x.local_date,
     local_time:x.local_time,scheduled:x.scheduled}))});
  }
  return json({ok:true,period:{from,to},jobs,
   guide:"One finished asset per job, platform-specific copy, manual scheduling and one owner completion. Times are recommended, not provider bookings.",
   optimisation:"Three social and two video production jobs per week. Existing CRM content themes; all five required networks covered. No claim of performance optimisation without verified engagement data."});
 }catch(error){console.error("Manual social job read",error instanceof Error?error.message:"unknown");
  return json({error:"Could not load the manual production calendar. No provider post was changed."},503);}
};
export const onRequestPost:PagesFunction<E>=async({request,env})=>{
 if(!await owner(request,env))return json({error:"Owner sign-in required."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)
  return json({error:"Use your signed-in CRM page."},403);
 if(!request.headers.get("content-type")?.toLowerCase().includes("application/json"))
  return json({error:"Expected JSON."},415);
 if(!env.EWM_MEDIA)return json({error:"Private content storage is unavailable."},503);
 if(Number(request.headers.get("content-length")||0)>2500)return json({error:"Request too large."},413);
 try{
  const raw=await request.text();
  if(raw.length>2500)return json({error:"Request too large."},413);
  const body=JSON.parse(raw) as Record<string,unknown>;
  const id=String(body.id||""),parsed=parseRunId(id);
  if(!parsed||body.confirmed!==true)return json({error:"Choose a genuine scheduled production job and confirm your own action."},400);
  if(parsed.day>melbourneDay())return json({error:"This production job cannot be completed before its production day."},409);
  const {record,job}=await jobFor(env,id);
  if(record?.status==="completed"){
   if(body.action!=="complete")return json({error:"This job is complete. Its records are preserved."},409);
   // Recover a completed job if the previous Today-marker write was interrupted.
   await markTodayComplete(env.EWM_MEDIA,id,parsed.kind,parsed.day,String(record.completed_at||new Date().toISOString()));
   return json({ok:true,already_completed:true,job});
  }
  const now=new Date().toISOString();
  const state:any=record||{schema:"ewm-manual-social-job-v1",id,kind:parsed.kind,day:parsed.day,
   status:"open",platforms:{},created_at:now};
  if(body.action==="set_platform"){
   const platform=String(body.platform||""),slot=job.platforms.find((x:any)=>x.platform===platform);
   if(!slot)return json({error:"That platform is not assigned to this job."},400);
   if(typeof body.scheduled!=="boolean")return json({error:"Tick or untick a platform."},400);
   const date=String(body.local_date||slot.local_date),time=String(body.local_time||slot.local_time);
   if(!isValidDay(date)||!VALID_TIME.test(time)||date<parsed.day||date>addDays(parsed.day,30))
    return json({error:"Use a valid scheduling date and Melbourne time within 30 days of this job."},400);
   state.platforms[platform]={scheduled:body.scheduled,local_date:date,local_time:time,
    recorded_at:body.scheduled?now:null,confirmation:body.scheduled?"owner_manual_confirmation":"not_confirmed"};
   state.updated_at=now;
   await saveRecord(env.EWM_MEDIA,state);
   const fresh=await jobFor(env,id);
   return json({ok:true,job:fresh.job,
    note:body.scheduled?"Your scheduling confirmation was saved. The CRM has not checked the provider.":"Scheduling tick removed."});
  }
  if(body.action!=="complete")return json({error:"Choose a supported action."},400);
  if(!job.platforms.length||job.platforms.some((x:any)=>!x.scheduled))
   return json({error:"Schedule and tick every required platform before completing the job."},409);
  state.status="completed";state.completed_at=now;state.updated_at=now;
  state.completion_basis="owner_checked_each_native_platform";
  await saveRecord(env.EWM_MEDIA,state);
  // Existing Today planner metadata; never asserts native publication.
  await markTodayComplete(env.EWM_MEDIA,id,parsed.kind,parsed.day,now);
  const fresh=await jobFor(env,id);
  return json({ok:true,job:fresh.job,note:"Manual scheduling job completed. No publication claim or provider request was made."});
 }catch(error){console.error("Manual social job update",error instanceof Error?error.message:"unknown");
  return json({error:"Could not save the scheduling confirmation. Refresh the job before retrying."},503);}
};
