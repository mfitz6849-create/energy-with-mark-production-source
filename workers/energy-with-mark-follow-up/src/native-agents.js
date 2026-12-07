import {NATIVE_AGENT_SCHEMA} from "../../../functions/native-agent-schema.mjs";
import {melbourneDateKey} from "../../../functions/melbourne-time.mjs";
import {GAME_ON,agentSlot,opportunityCandidates} from "../../../functions/native-agent-policy.mjs";
import {runDepartmentExperts} from "./department-agents.js";
import {inspectSystemHealth} from "./system-steward.js";
import {seedSharedKnowledge} from "./knowledge-directory.js";
import {rankEwmOpportunity} from "../../../functions/native-expert-strategy.mjs";
import {inspectIndexOnlySchema} from "../../../functions/index-only-migration-policy.mjs";
import {runWebsiteGrowth} from "./website-growth.js";
import {reconcileHeldIntelligence} from "./intelligence-intake.js";
import {businessManagerScorecard} from "../../../functions/business-manager-scorecard.mjs";
import {watchOfficialIntelligenceSources} from "./official-intelligence-watch.js";
const ch=x=>Number(x?.meta?.changes||0);
async function putJob(db,agent,key,title,detail,kind,status="delegated",href="/crm/agents/",priority=2){
 return db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?)")
 .bind(crypto.randomUUID(),agent,title,detail,status,priority,href,kind,key).run();
}
export async function research(db,now){
 // Never execute the expensive rollup until both exact migration 0028 indexes
 // are present. This reads only sqlite_master metadata, not prospect rows.
 const indexes=await db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE (type='table' AND name IN ('acquisition_prospects','acquisition_events')) OR (type='index' AND name IN ('acquisition_prospects_sector_summary_idx','acquisition_events_prospect_type_idx'))").all();
 if(indexes?.success===false||!Array.isArray(indexes?.results))
  throw Error("research_index_status_unavailable");
 const gate=inspectIndexOnlySchema(indexes.results,true);
 if(!gate.ready)return {status:"index_migration_pending",reason:gate.reason,counts_verified:false};
 const rows=await db.prepare("SELECT p.sector,COUNT(*) n, SUM(CASE WHEN p.contact_email IS NOT NULL AND trim(p.contact_email)<>'' THEN 1 ELSE 0 END) emails, SUM(CASE WHEN p.contact_basis<>'none' THEN 1 ELSE 0 END) supported, SUM(CASE WHEN EXISTS(SELECT 1 FROM acquisition_events e WHERE e.prospect_id=p.id AND e.event_type='reply_received') THEN 1 ELSE 0 END) replies FROM acquisition_prospects p WHERE p.contact_suppressed=0 AND p.status<>'disqualified' GROUP BY p.sector").all();
 if(rows?.success===false||!Array.isArray(rows?.results))throw Error("research_source_read_unavailable");
 const n=k=>Number(rows.results.find(x=>x.sector===k)?.n||0);
 const w=await db.prepare("SELECT COUNT(*) n FROM acquisition_prospects WHERE lower(verified_facts) LIKE '%workshop%' OR lower(verified_facts) LIKE '%mechanic%'").first();
 if(!w||!Number.isFinite(Number(w.n)))throw Error("research_workshop_count_unavailable");
 const choices=opportunityCandidates({clubs:n("club"),workshops:Number(w?.n||0),industrial:n("industrial")});
 for(const a of choices)await putJob(db,"prospect_intelligence","opportunity:"+a.key+":2026-11",a.title,
 a.count+" saved research records. Verify sources, duties, consent and a first batch before asking for one campaign approval. No messages approved or sent.",
 "opportunity_research","delegated","/crm/acquisition/");
 const ranked=rankEwmOpportunity((rows.results||[]).map(x=>({
  sector:x.sector,prospects:x.n,emails:x.emails,consent_supported:x.supported,replies:x.replies
 })));
 const selected=ranked.selected;
 if(selected&&selected.prospects){
  const key="research-priority:"+melbourneDateKey(now);
  await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE kind='research_priority' AND status='delegated' AND idempotency_key<>?").bind(key).run();
  await putJob(db,"prospect_intelligence",key,"Research priority: "+selected.sector,
   "The highest current source-evidence score is "+selected.score+" from "+selected.prospects+" records, "+selected.emails+" email fields, "+selected.consent_supported+" recorded contact bases and "+selected.replies+" observed replies. "+
   "Continue source verification and draft the first eligible batch; do not assume consent or send without approved campaign policy.",
   "research_priority","delegated","/crm/acquisition/",1);
 }
 return {opportunities:choices.length,clubs:n("club"),workshops:Number(w?.n||0),manufacturers:n("industrial"),
  selected_research_priority:selected?.sector||null,ranking_basis:"evidence_and_recorded_replies_not_revenue_forecast"};
}
async function website(db,now,fetcher){
 const catalogue=await seedSharedKnowledge(db,now);
 await db.prepare("INSERT OR IGNORE INTO ewm_knowledge_findings(id,title,category,summary,source_url,source_checked_at,jurisdiction,applicability,status,review_due_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
 .bind(GAME_ON.id,GAME_ON.title,GAME_ON.category,GAME_ON.summary,GAME_ON.source_url,GAME_ON.source_checked_at,GAME_ON.jurisdiction,GAME_ON.applicability,GAME_ON.status,GAME_ON.review_due_at).run();
 let ok=0,failed=[];
 for(const path of ["/","/sitemap.xml","/robots.txt"]){
  try{
   const res=await fetcher("https://energywithmark.com.au"+path,{method:"GET",signal:AbortSignal.timeout(5000)});
   if(res.ok)ok++;else failed.push(path);
  }catch{failed.push(path);}
 }
 // Only a homepage failure deserves an urgent owner interruption.
 if(!failed.includes("/"))await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE kind='website_health' AND status='waiting_owner'").run();
 if(failed.length)await putJob(db,"website_search","website-health:"+melbourneDateKey(now),
 "Public website availability needs checking",failed.join(", ")+" did not pass today's site availability check.",
 "website_health",failed.includes("/")?"waiting_owner":"delegated","/crm/release/",failed.includes("/")?1:3);
 // Source is not asserted to be newly checked until a genuine official read succeeds.
 let grantStatus="unverified";
 try{
  const response=await fetcher(GAME_ON.source_url,{method:"GET",signal:AbortSignal.timeout(6000)});
  if(response.ok){
   const html=(await response.text()).slice(0,600000).toLowerCase();
   grantStatus=html.includes("round 2")&&html.includes("early 2027")&&html.includes("closed")?"confirmed_future":"needs_review";
   await db.prepare("UPDATE ewm_knowledge_findings SET observed_at=?,observed_status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
    .bind(now.toISOString(),grantStatus,GAME_ON.id).run();
  }
 }catch{}
 if(grantStatus!=="confirmed_future")await putJob(db,"website_search","grant-review:"+melbourneDateKey(now),
 "Check official Game On grant update","Do not promote Round 2 as open until the official guidance confirms it.",
 "grant_review","delegated","/crm/library/");
 return {site_checks:3,available:ok,grant_source:grantStatus,source_catalogue:catalogue.catalogue};
}
// Keep owner decisions in sync with real eligible campaign evidence.
// An old approval must disappear after resolution and reappear only if it truly returns.
export async function syncCampaignOwnerDecisions(db,kind,desired=[]){
 const open=await db.prepare("SELECT id,idempotency_key FROM ewm_native_agent_jobs WHERE agent='business_manager' AND kind=? AND status='waiting_owner'").bind(kind).all();
 if(open?.success===false)throw Error("owner_decision_read_failed");
 const active=new Set(desired.map(x=>x.key));
 let closed=0;
 for(const old of open?.results||[]){
  if(active.has(old.idempotency_key))continue;
  const r=await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE id=? AND agent='business_manager' AND kind=? AND status='waiting_owner'")
   .bind(old.id,kind).run();
  closed+=Number(r?.meta?.changes||0);
 }
 for(const decision of desired){
  await putJob(db,"business_manager",decision.key,decision.title,decision.detail,
   kind,"waiting_owner","/crm/acquisition/#view=campaigns",1);
  // Refresh the same durable job if its count changed; reopen only a real newly-pending decision.
  await db.prepare("UPDATE ewm_native_agent_jobs SET status='waiting_owner',title=?,detail=?,updated_at=CURRENT_TIMESTAMP WHERE agent='business_manager' AND kind=? AND idempotency_key=? AND status IN ('waiting_owner','completed')")
   .bind(decision.title,decision.detail,kind,decision.key).run();
 }
 return {open:desired.length,closed};
}
async function manager(db){
 const r=await db.prepare("SELECT c.id,c.name,COUNT(*) n FROM acquisition_outreach_drafts d JOIN acquisition_campaigns c ON c.id=d.campaign_id WHERE d.status='held' AND c.status='active' AND c.channel='email' AND json_valid(d.eligibility_snapshot_json)=1 AND json_extract(d.eligibility_snapshot_json,'$.owner_approval_pending')=1 AND NOT EXISTS(SELECT 1 FROM acquisition_outreach_deliveries x WHERE x.draft_id=d.id) GROUP BY c.id,c.name").all();
 if(r?.success===false)throw Error("campaign_review_read_failed");
 const review=(r.results||[]).map(p=>({
  key:"campaign-review:"+p.id,title:"Review first campaign emails: "+p.name,
  detail:p.n+" exact messages await your approval. Opening the page does not send."
 }));
 const approvals=await syncCampaignOwnerDecisions(db,"campaign_approval",review);
 const paused=await db.prepare("SELECT a.campaign_id,c.name,a.approved_at FROM ewm_campaign_autopilot a JOIN acquisition_campaigns c ON c.id=a.campaign_id WHERE a.status='paused' ORDER BY a.updated_at DESC").all();
 if(paused?.success===false)throw Error("paused_campaign_read_failed");
 const hold=(paused.results||[]).map(c=>({
  key:"paused-campaign:"+c.campaign_id,title:"Campaign paused: "+c.name,
  detail:"The system stopped this approved campaign after a recorded exception or owner pause. Review the actual delivery and customer response evidence before deciding whether to launch a new campaign."
 }));
 const pauses=await syncCampaignOwnerDecisions(db,"campaign_paused",hold);
 return {campaigns_waiting_for_owner:approvals.open,paused_approved_campaigns:pauses.open,
  resolved_old_campaign_decisions:approvals.closed+pauses.closed};
}
// One stable manager follow-through job per campaign; never create hourly or
// daily duplicates and never grant send authority or change prospect eligibility.
export async function reconcileManagerSupplyJobs(db,scorecard){
 let created=0,updated=0,completed=0;
 for(const item of scorecard.campaign_supply||[]){
  if(item.status!=="active"||item.shortfall_today===null)continue;
  const key="business-manager:supply:"+item.id,short=item.shortfall_today;
  const detail=item.label+": target 10 NEW source-checked, release-hash-matched "+
   "contacts per Melbourne workday; observed "+item.newly_released_today+
   " so far, with "+item.released_unsent_backlog+
   " previously released unsent drafts. Prioritise verified research and exact CRM "+
   "acceptance using the EXISTING National Prospect Intelligence task. "+
   "Do not relax contact-ready rules, campaign approval, 50/50 share or 20-attempt limit.";
  const evidence=JSON.stringify({measured_at:scorecard.observed_at,
   melbourne_day:scorecard.melbourne_day,target:10,accepted_today:item.newly_released_today,
   existing_release_matched_backlog:item.released_unsent_backlog,
   completion_claim:"source_verified_send_ready_supply_only_not_email_delivery"});
  const existing=await db.prepare("SELECT id,status FROM ewm_native_agent_jobs WHERE idempotency_key=?")
   .bind(key).first();
  if(short>0){
   if(existing){
    const r=await db.prepare("UPDATE ewm_native_agent_jobs SET status='delegated',detail=?,evidence_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('delegated','completed')")
     .bind(detail,evidence,existing.id).run();
    updated+=Number(r.meta?.changes||0);
   }else{
    const r=await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,evidence_json) VALUES(?,'business_manager',?,?,'delegated',1,'/crm/acquisition/','verified_prospect_supply',?,?)")
     .bind(crypto.randomUUID(),"Restore "+item.label+" verified prospect supply",detail,key,evidence).run();
    created+=Number(r.meta?.changes||0);
   }
  }else if(existing?.status==="delegated"){
   const r=await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',detail=?,evidence_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='delegated'")
    .bind(detail,evidence,existing.id).run();
   completed+=Number(r.meta?.changes||0);
  }
 }
 return {created,updated,completed,external_emails_sent:0,customer_contact_eligibility_changed:false};
}
// A single retry after a failed slot keeps recovery unattended and bounded.
export async function claimNativeAgentRun(db,name,slot,now=new Date()){
 const claim=async key=>db.prepare("INSERT OR IGNORE INTO ewm_native_agent_runs(id,agent,slot,started_at,status) VALUES(?,?,?,?,'running')")
  .bind(crypto.randomUUID(),name,key,now.toISOString()).run();
 if(ch(await claim(slot)))return {slot,retry:false};
 const prior=await db.prepare("SELECT status,started_at FROM ewm_native_agent_runs WHERE agent=? AND slot=?").bind(name,slot).first();
 const began=Date.parse(prior?.started_at||"");
 const stale=prior?.status==="running"&&Number.isFinite(began)&&now.getTime()-began>=30*60000;
 if(prior?.status!=="failed"&&!stale)return null;
 const key=slot+"-retry1";
 return ch(await claim(key))?{slot:key,retry:true}:null;
}
export async function runNativeAgents(env,now=new Date(),fetcher=fetch){
 if(!env?.DB)return {status:"database_unavailable"};
 const db=env.DB,results={};
 const workerVersion=String(env.CF_VERSION_METADATA?.id||"");
 const runtimeVersion=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workerVersion)?workerVersion:null;
 for(const sql of NATIVE_AGENT_SCHEMA)await db.prepare(sql).run();
 for(const name of ["prospect_intelligence","website_search","business_manager"]){
  const slot=agentSlot(name,now);
  if(!slot){results[name]={status:"outside_schedule"};continue;}
  const claim=await claimNativeAgentRun(db,name,slot,now);
  if(!claim){results[name]={status:"already_run"};continue;}
  let status="completed",value={};
  try{
   if(name==="prospect_intelligence"){
    value=await research(db,now);
    if(value.status==="index_migration_pending")status="partial";
   }
   if(name==="website_search"){
    const growth=await runWebsiteGrowth(env,now,fetcher);
    const officialAndSite=growth.detailed_audit?await website(db,now,fetcher):null;
    value={growth,officialAndSite,
      note:"Public checks and CRM funnel counts are not independently measured Google/AI search traffic."};
    if(growth.issues>0||(officialAndSite&&officialAndSite.available<3))status="partial";
   }
   if(name==="business_manager"){
    const coordinator=await manager(db);
    const departments=await runDepartmentExperts(env,now);
    const health=await inspectSystemHealth(env,now);
    // Source-check at most two existing internal Knowledge Hub transfers per manager slot.
    // This creates only internal delegated work, never customer-facing actions.
    const intelligence=await reconcileHeldIntelligence(db,fetcher);
    const officialWatch=await watchOfficialIntelligenceSources(db,now,fetcher);
    let performance={status:"unverified"},supplyJobs={created:0,updated:0,completed:0};
    try{
     performance=await businessManagerScorecard(db,now);
     supplyJobs=await reconcileManagerSupplyJobs(db,performance);
    }catch(error){
     performance={status:"unavailable",reason:error instanceof Error?error.name:"source_unavailable"};
     status="partial";
    }
    value={...coordinator,departments,health,intelligence,officialWatch,performance,supplyJobs};
    // The independent 15-minute Worker watchdog checks this manager too.
    if(departments.status!=="completed")status="partial";
   }
  }catch(error){status="failed";value={error:error instanceof Error?error.name:"agent_failure"};}
  await db.prepare("UPDATE ewm_native_agent_runs SET status=?,completed_at=?,summary_json=? WHERE agent=? AND slot=?")
   .bind(status,new Date().toISOString(),JSON.stringify({...value,runtime_worker_version_id:runtimeVersion}),name,claim.slot).run();
  results[name]={status,retry:claim.retry,...value};
 }
 return {status:"native_cycle",results,marketing_sent:0,website_changes:0,paid_model_calls:0};
}