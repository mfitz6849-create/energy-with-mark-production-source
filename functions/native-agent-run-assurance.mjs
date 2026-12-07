// Read-only evidence of native scheduler execution; this is NOT customer workflow certification.
import {agentSlot} from "./native-agent-policy.mjs";
export const NATIVE_ASSURANCE_AGENTS=Object.freeze([
 {id:"business_manager",label:"AI Business Manager"},
 {id:"prospect_intelligence",label:"National Prospect Intelligence"},
 {id:"website_search",label:"Website & AI Search"}
]);
const valid=t=>{const ms=Date.parse(String(t||""));return Number.isFinite(ms)?ms:null;};
const baseSlot=s=>String(s||"").replace(/-retry1$/,"");
function versionSeenOnRun(run){
 const source=run?.summary_json;
 if(typeof source!=="string"||source.length>100000)return null;
 try{
  const id=JSON.parse(source)?.runtime_worker_version_id;
  return typeof id==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)?id:null;
 }catch{return null;}
}
function melbourneMinute(now){
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:"Australia/Melbourne",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
 }).formatToParts(now).map(x=>[x.type,x.value]));
 return Number(parts.hour)*60+Number(parts.minute);
}
function dueNow(agent,now){
 const minute=melbourneMinute(now);
 // Once the workday has passed its first run, a missing Business Manager
 // cycle remains a problem after 4:30 pm. The agent itself stays off-hours.
 // A daily D1-heavy sector rollup is due from 11:20 Melbourne after the
 // 11:00 daily free-tier reset. Continue watching the same daily window
 // through the afternoon, rather than treating each subsequent hour as a miss.
 if(agent==="prospect_intelligence"){
  if(minute<11*60+20)return null;
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
   timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
  }).formatToParts(now).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day+"-daily-11";
 }
 if(agent==="business_manager"){
  if(minute<8*60+50)return null;
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
   timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit",weekday:"short"
  }).formatToParts(now).map(x=>[x.type,x.value]));
  if(p.weekday==="Sat"||p.weekday==="Sun")return null;
  return p.year+"-"+p.month+"-"+p.day;
 }
 const slot=agentSlot(agent,now);
 if(!slot)return null;
 // The existing 15-minute Cron has a reasonable grace interval to claim an hourly slot.
 return minute%60>=20?slot:null;
}
export function summarizeNativeRunEvidence(rows=[],now=new Date()){
 const time=now.getTime(),source=Array.isArray(rows)?rows:[];
 const agents=NATIVE_ASSURANCE_AGENTS.map(agent=>{
  const eligible=source.filter(x=>x.agent===agent.id&&valid(x.started_at)!==null&&valid(x.started_at)<=time)
   .sort((a,b)=>valid(b.started_at)-valid(a.started_at));
  const latest=eligible[0]||null;
  const byWindow=new Map();
  for(const run of eligible)if(!byWindow.has(baseSlot(run.slot)))byWindow.set(baseSlot(run.slot),run);
  const windows=[...byWindow.values()];
  const completed=windows.filter(x=>x.status==="completed").length;
  const failed=windows.filter(x=>x.status==="failed").length;
  const partial=windows.filter(x=>x.status==="partial").length;
  const expected=dueNow(agent.id,now);
  const latestWindow=latest?baseSlot(latest.slot):null;
  const overdue=Boolean(expected&&expected!==latestWindow);
  const abandoned=Boolean(latest?.status==="running"&&time-valid(latest.started_at)>=30*60000);
  // A completed partial run may have website or research findings: do not
  // mistake its business outcome for a crashed or missing scheduler.
  const schedule_issue=overdue||abandoned||latest?.status==="failed";
  const outcome_attention=!schedule_issue&&latest?.status==="partial";
  const state=schedule_issue?"needs_attention":outcome_attention?"findings_need_attention":
   !latest?"no_evidence":completed>=2&&latest.status==="completed"?"repeatable_runs_recorded":"gathering_evidence";
  return {
   id:agent.id,label:agent.label,state,latest_status:latest?.status||null,
   running_worker_version_id:versionSeenOnRun(latest),
   latest_started_at:latest?.started_at||null,completed_windows:completed,failed_windows:failed,
   partial_windows:partial,overdue,schedule_issue,outcome_attention,
   scheduled_now:agentSlot(agent.id,now)!==null,
   scope:"native_scheduler_records_only_not_end_to_end_business_acceptance"
  };
 });
 return {agents,attention_count:agents.filter(x=>x.state==="needs_attention").length,
  findings_count:agents.filter(x=>x.state==="findings_need_attention").length,
  repeatable_count:agents.filter(x=>x.state==="repeatable_runs_recorded").length,
  evidence_policy:"Repeated native Worker records do not establish customer delivery, search traffic, social publication or revenue."};
}
