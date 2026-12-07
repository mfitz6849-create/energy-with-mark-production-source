// System Steward runs within the existing business manager, not another scheduler.
import {melbourneDateKey} from "../../../functions/melbourne-time.mjs";
export async function inspectSystemHealth(env,now=new Date()){
 if(!env?.DB)return {status:"database_unavailable"};
 const db=env.DB;
 const findings=[],sources=[["lark","SELECT status FROM lark_mail_connection WHERE id=1"],
  ["calendar","SELECT status FROM google_calendar_connection WHERE id=1"]];
 for(const [name,sql] of sources){
  try{
   const row=await db.prepare(sql).first(),state=String(row?.status||"not_connected");
   if(state==="connected"){
    await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE kind=? AND status IN ('delegated','waiting_owner')").bind("provider_health:"+name).run();
   }else findings.push({provider:name,state,needs_owner:state==="reauthorization_required"});
  }catch{findings.push({provider:name,state:"unavailable",needs_owner:false});}
 }
 for(const p of findings){
  const status=p.needs_owner?"waiting_owner":"delegated",key="system:provider:"+p.provider+":"+melbourneDateKey(now);
  await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?)")
   .bind(crypto.randomUUID(),"system_steward","Check "+p.provider+" service",
    p.needs_owner?"The provider has explicitly requested renewed owner authorisation.":"Check the existing provider configuration and recorded connection; do not assume it is disconnected.",
    status,p.needs_owner?1:3,p.provider==="lark"?"/crm/communications/":"/crm/calendar-setup/",
    "provider_health:"+p.provider,key,JSON.stringify({observed_status:p.state,source:"production_d1"})).run();
 }
 return {status:"completed",connections_checked:sources.length,findings:findings.map(f=>({provider:f.provider,state:f.state})),no_paid_actions:true};
}