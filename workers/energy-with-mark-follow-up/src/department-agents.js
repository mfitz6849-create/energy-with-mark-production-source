import {EWM_DEPARTMENTS,agentActionRisk} from "../../../functions/native-expert-policy.mjs";
const safeInt=x=>Math.max(0,Number(x||0));
async function record(db,agent,key,title,detail,kind,{status="delegated",href,priority=2,count=0}={}){
 const policy=agentActionRisk(status==="waiting_owner"?"major_decision":"create_internal_job");
 const owner=status==="waiting_owner"&&policy.owner_approval;
 if(status==="waiting_owner"&&!owner)throw Error("owner_gate_policy");
 const path=href||EWM_DEPARTMENTS.find(d=>d.id===agent)?.section||"/crm/agents/";
 const evidence=JSON.stringify({source:"production_d1",observed_count:safeInt(count),automatic_action:"internal_job_only"});
 // Reuse the open task rather than placing a fresh copy on Today each day.
 const existing=await db.prepare("SELECT id FROM ewm_native_agent_jobs WHERE agent=? AND kind=? AND status=? ORDER BY created_at ASC LIMIT 1")
  .bind(agent,kind,status).first();
 if(existing?.id){
  await db.prepare("UPDATE ewm_native_agent_jobs SET detail=?,evidence_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status=?")
   .bind(detail,evidence,existing.id,status).run();
  return {meta:{changes:0}};
 }
 return db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?)")
  .bind(crypto.randomUUID(),agent,title,detail,status,priority,path,kind,key,evidence).run();
}
const checks=[
 {agent:"customer_service",kind:"customer_triage",sql:"SELECT COUNT(*) n FROM enquiries WHERE lower(status)='new'",
  title:"Triage new customer enquiries",detail:n=>n+" new enquiries need routine review, customer context and an appropriate next action.",href:"/crm/customers/"},
 {agent:"energy_assessment",kind:"assessment_quality",sql:"SELECT COUNT(*) n FROM assessment_reports WHERE status IN ('owner_review','rejected')",
  title:"Review assessment evidence and reports",detail:n=>n+" assessment reports need data/quality checks before any customer delivery.",href:"/crm/customers/"},
 {agent:"proposals_installation",kind:"proposal_followthrough",sql:"SELECT COUNT(DISTINCT e.id) n FROM activity_events a\n    JOIN enquiries e ON e.id=a.enquiry_id JOIN opportunities o ON o.id=e.opportunity_id\n    WHERE a.event_type='proposal_lifecycle_recorded'\n      AND CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.action') END='sent_confirmed'\n      AND lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')\n      AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')\n      AND NOT EXISTS (SELECT 1 FROM activity_events acceptance WHERE acceptance.enquiry_id=e.id\n        AND acceptance.event_type='project_milestone_recorded'\n        AND CASE WHEN json_valid(acceptance.details_json) THEN json_extract(acceptance.details_json,'$.action') END='customer_acceptance_recorded'\n        AND CASE WHEN json_valid(acceptance.details_json) THEN json_extract(acceptance.details_json,'$.opensolar_project_id') END=\n            CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.opensolar_project_id') END\n        AND CASE WHEN json_valid(acceptance.details_json) THEN json_extract(acceptance.details_json,'$.proposal_version') END=\n            CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.proposal_version') END\n        AND acceptance.occurred_at>=a.occurred_at)",
  title:"Check proposal follow-through",detail:n=>n+" active sent-proposal enquiries still await a recorded acceptance or closure. Verify responses and scheduled next actions.",href:"/crm/proposals/"},
 {agent:"marketing",kind:"social_approval",sql:"SELECT COUNT(*) n FROM social_batches WHERE status='pending_owner_approval'",
  title:"Review prepared marketing",detail:n=>n+" saved social batches need the owner's initial approval. Routine approved publishing remains delegated.",href:"/crm/social/",owner:true},
 {agent:"marketing",kind:"social_publication_check",sql:"SELECT COUNT(*) n FROM social_batches WHERE status IN ('approved_pending_handoff','reported_unverified')",
  title:"Confirm scheduled or published social posts",detail:n=>n+" approved items need provider results checked. Do not assume a scheduled post is published.",href:"/crm/social/"},
 {agent:"knowledge_research",kind:"knowledge_refresh",sql:"SELECT COUNT(*) n FROM ewm_knowledge_findings WHERE datetime(review_due_at)<datetime('now') OR status='needs_review'",
  title:"Refresh out-of-date industry and government research",detail:n=>n+" findings need current primary-source verification before use in campaigns or customer advice.",href:"/crm/library/"},
 {agent:"finance_performance",kind:"commission_review",sql:"SELECT COUNT(DISTINCT e.id) n FROM activity_events a\n    JOIN enquiries e ON e.id=a.enquiry_id\n    WHERE a.event_type='project_milestone_recorded'\n      AND CASE WHEN json_valid(a.details_json) THEN json_extract(a.details_json,'$.action') END IN\n        ('installation_outcome_confirmed','final_customer_payment_reconciled')\n      AND NOT EXISTS (SELECT 1 FROM activity_events paid WHERE paid.enquiry_id=e.id\n        AND paid.event_type='project_milestone_recorded'\n        AND CASE WHEN json_valid(paid.details_json) THEN json_extract(paid.details_json,'$.action') END='commission_payment_reconciled'\n        AND paid.occurred_at>=a.occurred_at)",
  title:"Reconcile installation and commission evidence",detail:n=>n+" installation/payment milestones have no later confirmed commission reconciliation. Check the financial evidence; never assume payment.",href:"/crm/performance/"}
];
export async function runDepartmentExperts(env,now=new Date()){
 if(!env?.DB)return {status:"database_unavailable",completed:0};
 const db=env.DB,day=new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 let reviewed=0,assigned=0,failed=[];
 for(const check of checks){
  try{
   const n=safeInt((await db.prepare(check.sql).first())?.n);reviewed++;
   if(!n){
    // A no-longer-present exception is not an owner's unfinished job.
    await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE kind=? AND status IN ('delegated','waiting_owner')")
     .bind(check.kind).run();
    continue;
   }
   const status=check.owner?"waiting_owner":"delegated";
   const saved=await record(db,check.agent,"dept:"+check.kind+":"+day,check.title,check.detail(n),
    check.kind,{status,href:check.href,priority:check.owner?2:3,count:n});
   if(Number(saved.meta?.changes||0)===1)assigned++;
  }catch(error){failed.push({agent:check.agent,kind:check.kind,error:error instanceof Error?error.name:"source_unavailable"});}
 }
 return {status:failed.length?"partial":"completed",departments_covered:EWM_DEPARTMENTS.length,
  checks_reviewed:reviewed,internal_jobs_created:assigned,source_errors:failed.slice(0,5),
  outbound_messages_sent:0,owner_approvals_bypassed:0};
}