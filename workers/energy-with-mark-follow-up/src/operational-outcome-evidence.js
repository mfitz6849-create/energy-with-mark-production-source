// Existing cron outcome telemetry only. NEVER triggers or repeats a send,
// research import, appointment, publication or D1 query.
export const OUTCOME_KEY="operational-assurance/v1/hourly-workflow-outcomes.json";
const NAMES=new Set(["native_agents","research_intake","studio_source_intake",
 "finished_posts","social_production","mail_inbox","assessment_delivery",
 "sent_history","customer_followups","aftercare","proposal_followups",
 "acquisition_outreach","imap_inbound","smtp_auth_probe"]);
const COUNT_KEYS=new Set(["attempted","accepted_by_lark","registered","already",
 "pending_media","invalid","tracked","imported","checked","duplicates","held",
 "deferred","uncertain","matched","stored","sent","scheduled","published",
 "processed","eligible","considered","source_rows","marketing_sent",
 "replies","bounces","remaining"]);
export function safeStageOutcome(name,result){
 if(!NAMES.has(name))return null;
 let status=typeof result?.status==="string"?result.status:"completed";
 if(!/^[a-z][a-z0-9_]{0,50}$/.test(status))status="unclassified";
 const counts={};
 if(result&&typeof result==="object")for(const key of COUNT_KEYS){
  const value=result[key];
  if(Number.isSafeInteger(value)&&value>=0&&value<=1000000)counts[key]=value;
 }
 return {name,status,counts,evidence_class:"actual_worker_stage_return_not_provider_delivery_certification"};
}
export function stageFailed(name){
 if(!NAMES.has(name))return null;
 return {name,status:"failed",counts:{},
  evidence_class:"worker_stage_error_no_customer_data"};
}
export function compactWorkflowOutcomes(summary,now=new Date()){
 const stages=summary?.stages&&typeof summary.stages==="object"?summary.stages:{};
 const entries=Object.entries(stages).filter(([name])=>NAMES.has(name))
  .map(([name,item])=>item?.status&&typeof item.status==="string"?
    {name,status:item.status.slice(0,51),
     counts:Object.fromEntries(Object.entries(item.counts||{}).filter(
      ([key,value])=>COUNT_KEYS.has(key)&&Number.isSafeInteger(value)&&value>=0&&value<=1000000)),
     evidence_class:"actual_worker_stage_return_not_provider_delivery_certification"}:
     stageFailed(name)).filter(Boolean);
 const sent=entries.find(x=>x.name==="acquisition_outreach");
 return {schema:"ewm-operational-workflow-outcomes-v1",
  checked_at:now.toISOString(),slot:now.toISOString().slice(0,13),
  mail_status:/^(ok|failed|blocked|deferred|reauthorization_required)$/.test(String(summary?.mail_status||""))?
   summary.mail_status:"unverified",
  stages:entries.slice(0,14),
  prospecting:{provider_accepted:Number(sent?.counts?.accepted_by_lark||0),
   status:sent?.status||"not_observed"},
  evidence_class:"real_worker_execution_results_only",
  workflows_certified:0,customer_messages_sent_by_assurance:0,
  cloudflare_cost:{d1_queries:0,provider_requests:0,r2_writes:1}
 };
}
export async function saveHourlyWorkflowOutcomes(env,scheduledTime,summary){
 const time=new Date(scheduledTime);
 if(!Number.isFinite(time.getTime())||time.getUTCMinutes()!==0)
  return {state:"not_hourly_slot",saved:false};
 if(!env?.EWM_MEDIA?.put||!env?.EWM_MEDIA?.get)
  return {state:"storage_missing",saved:false};
 const payload=compactWorkflowOutcomes(summary,time);
 try{
  // One bounded read permits 24 recent hourly evidence samples without
  // an unbounded R2 listing, new D1 table or another storage object.
  const previous=await env.EWM_MEDIA.get(OUTCOME_KEY);
  let last=null;
  if(previous){try{last=await previous.json();}catch{/* Invalid history is not trusted. */}}
  if(last?.slot===payload.slot)return {state:"already_saved",saved:false};
  const history=(Array.isArray(last?.recent)?last.recent:[])
   .filter(x=>typeof x?.slot==="string"&&x.slot!==payload.slot)
   .slice(-23);
  history.push({slot:payload.slot,mail_status:payload.mail_status,
   prospecting:payload.prospecting,
   stages:payload.stages.map(x=>({name:x.name,status:x.status,counts:x.counts}))});
  payload.recent=history;
  await env.EWM_MEDIA.put(OUTCOME_KEY,JSON.stringify(payload),{
   httpMetadata:{contentType:"application/json"},
   customMetadata:{slot:payload.slot,status:payload.mail_status}
  });
  return {state:"saved",saved:true,stage_count:payload.stages.length,
   accepted_by_lark:payload.prospecting.provider_accepted,d1_queries:0,
   r2_reads:1,r2_writes:1};
 }catch{return {state:"storage_failed",saved:false};}
}
