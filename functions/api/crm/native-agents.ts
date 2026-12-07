import {isOwnerApplicationHost,requireOwner,type Env} from "../../_auth";
import {summarizeNativeRunEvidence} from "../../native-agent-run-assurance.mjs";
import {businessManagerScorecard} from "../../business-manager-scorecard.mjs";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export const onRequestGet:PagesFunction<Env>=async({request,env})=>{
 if(!isOwnerApplicationHost(new URL(request.url).hostname)||!(await requireOwner(request,env)))
  return reply({error:"Owner access required"},401);
 const url=new URL(request.url),view=url.searchParams.get("view")||"today";
 try{
  if(view==="business_manager"){
   const [performance,run,jobs]=await Promise.all([
    businessManagerScorecard(env.DB,new Date()),
    env.DB.prepare("SELECT started_at,status,summary_json FROM ewm_native_agent_runs WHERE agent='business_manager' ORDER BY started_at DESC LIMIT 1").first(),
    env.DB.prepare("SELECT title,detail,status,updated_at,action_href,kind FROM ewm_native_agent_jobs WHERE agent='business_manager' AND kind='verified_prospect_supply' AND status IN ('delegated','held') ORDER BY priority,updated_at DESC LIMIT 4").all()
   ]);
   return reply({ok:true,view,performance,last_manager_cycle:run?{
    started_at:run.started_at,status:run.status}:null,
    current_improvement_jobs:jobs.results||[],
    note:"Manager jobs coordinate existing specialist work. They do not approve sends or prove results."});
  }
  if(view==="assurance"){
   const rows=await env.DB.prepare("SELECT agent,slot,status,started_at,completed_at,summary_json FROM ewm_native_agent_runs WHERE datetime(started_at)>=datetime('now','-8 days') ORDER BY started_at DESC LIMIT 450").all();
   if(rows.success===false)throw Error("native_run_read_failed");
   const deployment=env as Env&{CF_PAGES_COMMIT_SHA?:string;CF_PAGES_BRANCH?:string};
   const commit=String(deployment.CF_PAGES_COMMIT_SHA||"").trim();
   const branch=String(deployment.CF_PAGES_BRANCH||"").trim();
   return reply({ok:true,view,observed_at:new Date().toISOString(),
    ...summarizeNativeRunEvidence(rows.results||[],new Date()),
    live_pages_release:/^[a-f0-9]{40}$/i.test(commit)?commit:null,
    live_pages_branch:/^[a-z0-9/_-]{1,100}$/i.test(branch)?branch:null,
    release_identity_source:"Cloudflare_Pages_runtime_if_available",
    native_worker_execution_source:"production_D1_run_records",
    business_acceptance:"unverified",external_provider_results_certified:false});
  }
  if(view==="knowledge"){
   const q=(url.searchParams.get("q")||"").trim().slice(0,70);
   const rows=await env.DB.prepare("SELECT id,title,category,summary,source_url,source_checked_at,jurisdiction,applicability,status,review_due_at,observed_at,observed_status FROM ewm_knowledge_findings WHERE ?='' OR instr(lower(title||' '||summary),lower(?))>0 ORDER BY updated_at DESC LIMIT 30").bind(q,q).all();
   return reply({ok:true,view,findings:rows.results||[],source_count:(rows.results||[]).length,not_a_live_grant_application:true});
  }
  if(view==="website"){
   const [checks,pulses,run,queued]=await Promise.all([
    env.DB.prepare("SELECT slot,path,http_status,state,issues_json,checked_at FROM ewm_website_checks ORDER BY checked_at DESC LIMIT 24").all(),
    env.DB.prepare("SELECT slot,observed_at,current_json,previous_json,search_data_verified FROM ewm_website_funnel_snapshots ORDER BY observed_at DESC LIMIT 8").all(),
    env.DB.prepare("SELECT status,started_at,completed_at,summary_json FROM ewm_native_agent_runs WHERE agent='website_search' ORDER BY started_at DESC LIMIT 1").first(),
    env.DB.prepare("SELECT title,detail,status,action_href,updated_at FROM ewm_native_agent_jobs WHERE agent='website_search' AND status IN ('delegated','waiting_owner') ORDER BY priority,updated_at DESC LIMIT 6").all()
   ]);
   return reply({ok:true,view,observed_at:new Date().toISOString(),website_run:run||null,
    checks:checks.results||[],funnel:pulses.results||[],priorities:queued.results||[],
    // The owner supplied a GA4 report link; it is a navigation aid, not OAuth access.
    ga4_report_url:"https://analytics.google.com/analytics/web/#/a403948843p549146575/reports/intelligenthome?params=_u..nav%3Dmaui",
    ga4_property_id_owner_supplied:"549146575",
    ga4_measurement_id_in_public_tag:"G-22EYYXBP2S",
    ga4_property_measurement_mapping_verified:false,
    search_console_connected_and_verified:false,ga4_authenticated_sessions_verified:false,
    bing_search_metrics_verified:false,ai_search_citations_verified:false,
    metric_note:"Anonymous check events and public enquiry counts are not visitor sessions or source-attributed conversion rates."});
  }
  if(view!=="today"&&view!=="operations")return reply({error:"Unsupported view"},400);
  const [jobs,runs,knowledge,policies,deliveries,intelligenceCount,intelligenceJobs]=await Promise.all([
   env.DB.prepare(`SELECT j.id,j.agent,j.title,j.detail,j.status,j.priority,j.action_href,j.kind,j.created_at,j.updated_at
      FROM ewm_native_agent_jobs j
      WHERE j.status IN ('waiting_owner','delegated','held')
        AND (j.agent<>'business_manager' OR j.kind<>'campaign_approval' OR j.status<>'waiting_owner'
          OR EXISTS (
            SELECT 1 FROM acquisition_campaigns c JOIN acquisition_outreach_drafts d ON d.campaign_id=c.id
            WHERE j.idempotency_key='campaign-review:'||c.id
              AND c.status='active' AND c.channel='email' AND d.status='held'
              AND json_valid(d.eligibility_snapshot_json)=1
              AND json_extract(d.eligibility_snapshot_json,'$.owner_approval_pending')=1
              AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id)
          ))
      ORDER BY CASE WHEN j.status='waiting_owner' THEN 0 ELSE 1 END,j.priority,j.created_at LIMIT 50`).all(),
   env.DB.prepare("SELECT r.agent,r.status,r.started_at,r.completed_at,r.summary_json FROM ewm_native_agent_runs r WHERE r.id=(SELECT z.id FROM ewm_native_agent_runs z WHERE z.agent=r.agent ORDER BY z.started_at DESC,z.id DESC LIMIT 1)").all(),
   env.DB.prepare("SELECT COUNT(*) n FROM ewm_knowledge_findings").first(),
   env.DB.prepare("SELECT COUNT(*) n FROM ewm_campaign_autopilot WHERE status='active' AND expires_at>?").bind(new Date().toISOString()).first(),
   env.DB.prepare("SELECT COUNT(*) n FROM acquisition_outreach_deliveries WHERE status='sent' AND sent_at>=datetime('now','-7 days')").first(),
   env.DB.prepare("SELECT COUNT(*) n FROM ewm_knowledge_findings WHERE id LIKE 'intel-%'").first(),
   env.DB.prepare("SELECT status,COUNT(*) n FROM ewm_native_agent_jobs WHERE kind IN ('intelligence_verification','intelligence_action','intelligence_source_change') GROUP BY status").all()
  ]);
  const tasks=jobs.results||[];
  return reply({ok:true,view,observed_at:new Date().toISOString(),owner_decisions:tasks.filter(x=>x.status==="waiting_owner"),
   delegated:view==="operations"?tasks.filter(x=>x.status!=="waiting_owner"):[],
   delegated_count:tasks.filter(x=>x.status==="delegated").length,
   knowledge_count:Number(knowledge?.n||0),runs:runs.results||[],
   intelligence_summary:{source_checked_findings:Number(intelligenceCount?.n||0),
     internal_tasks_assigned:(intelligenceJobs.results||[]).filter(x=>x.status==='delegated').reduce((n,x)=>n+Number(x.n||0),0),
     internal_tasks_completed:(intelligenceJobs.results||[]).filter(x=>x.status==='completed').reduce((n,x)=>n+Number(x.n||0),0),
     actual_external_implementation_verified:false},
   approved_campaign_policies:Number(policies?.n||0),
   confirmed_outreach_sends_last_7_days:Number(deliveries?.n||0),
   runtime:"native_worker_scheduled",campaign_policy_autopilot_verified:false,
   paid_ai_inference_enabled:false,warning:"Native job scheduling and source research do not approve sends, change customer pages or replace campaign approval."});
 }catch(error){
  return reply({ok:false,error:"Native agent records are not yet available in the live CRM. Confirm the scheduled Worker and D1 schema bootstrap.",code:"native_agent_schema_pending"},503);
 }
};