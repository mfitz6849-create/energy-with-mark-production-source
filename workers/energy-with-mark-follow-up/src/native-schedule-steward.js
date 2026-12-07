// Autonomous internal repair queue for observed native schedule failures.
// Never sends email, publishes content, changes customer records, or spends money.
import {summarizeNativeRunEvidence} from "../../../functions/native-agent-run-assurance.mjs";
export async function inspectNativeScheduleHealth(env,now=new Date()){
 const db=env?.DB;if(!db?.prepare)return {status:"database_unavailable",issues:0};
 let records;
 try{
  records=await db.prepare("SELECT agent,slot,status,started_at,completed_at FROM ewm_native_agent_runs WHERE datetime(started_at)>=datetime('now','-8 days') ORDER BY started_at DESC LIMIT 450").all();
  if(records?.success===false)throw Error("native_run_query_failed");
 }catch{
  return {status:"source_unavailable",issues:0,no_healthy_claim:true};
 }
 const evidence=summarizeNativeRunEvidence(records?.results||[],now),day=new Intl.DateTimeFormat("en-CA",{
  timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"
 }).format(now);
 let tasks=0,resolved=0,errors=0;
 for(const agent of evidence.agents){
  const kind="native_schedule:"+agent.id;
  try{
   if(agent.state!=="needs_attention"){
    // A running or unverified attempt is not recovery evidence.
    if((agent.latest_status==="completed"||agent.latest_status==="partial")&&!agent.overdue){
     const r=await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE kind=? AND status='delegated'").bind(kind).run();
     resolved+=Number(r?.meta?.changes||0);
    }
    continue;
   }
   const detail="Scheduled "+agent.label+" evidence needs investigation. Latest run: "+(agent.latest_status||"none")+
    " at "+(agent.latest_started_at||"not recorded")+". Missing current scheduled window: "+agent.overdue+
    ". Retry once where safe, inspect Worker logs and source data, then verify a new completed run.";
   const existing=await db.prepare("SELECT id FROM ewm_native_agent_jobs WHERE kind=? AND status='delegated' ORDER BY created_at LIMIT 1").bind(kind).first();
   if(existing?.id){
    await db.prepare("UPDATE ewm_native_agent_jobs SET detail=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND kind=? AND status='delegated'")
     .bind(detail,existing.id,kind).run();continue;
   }
   const r=await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,evidence_json) VALUES(?,'system_steward',?,?,'delegated',2,'/crm/agents/',?,?,?)")
    .bind(crypto.randomUUID(),"Investigate "+agent.label+" schedule",detail,kind,
     "system:native-schedule:"+agent.id+":"+day,
     JSON.stringify({source:"ewm_native_agent_runs",observed_at:now.toISOString(),
      latest_status:agent.latest_status,overdue:agent.overdue,owner_approval_required:false})).run();
   tasks+=Number(r?.meta?.changes||0);
   if(Number(r?.meta?.changes||0)===0){
    // A same-day recurrence must reopen its original durable repair item.
    const reopened=await db.prepare("UPDATE ewm_native_agent_jobs SET status='delegated',detail=?,updated_at=CURRENT_TIMESTAMP WHERE kind=? AND idempotency_key=? AND status='completed'")
     .bind(detail,kind,"system:native-schedule:"+agent.id+":"+day).run();
    tasks+=Number(reopened?.meta?.changes||0);
   }
  }catch{errors++;}
 }
 return {status:errors?"partial":"completed",agents_checked:evidence.agents.length,
  issues:evidence.attention_count,specialist_findings:evidence.findings_count,internal_repairs_created:tasks,automatically_closed:resolved,
  source:"production_d1_native_run_records",customer_messages_sent:0};
}
