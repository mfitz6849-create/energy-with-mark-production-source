import {WEBSITE_ROUTES,melbourneWebsiteCadence,inspectLandingPage,conversionPulse,decideWebsiteFocus} from "../../../functions/native-website-growth-policy.mjs";
const base="https://energywithmark.com.au";
const n=v=>Math.max(0,Number(v||0));
async function delegated(db,key,title,detail,kind="website_growth",priority=2,href="/crm/agents/",source=base){
 return db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,source_url,evidence_json) VALUES(?,'website_search',?,?,'delegated',?,?,?,?,?,?)")
 .bind(crypto.randomUUID(),title,detail,priority,href,kind,key,source,JSON.stringify({evidence:"live_public_check_and_D1",requires_owner:false,external_marketing_sent:false})).run();
}
async function siteCheck(db,path,now,slot,fetcher){
 let status=0,html="",state="unavailable",issues=["http_status"];
 try{
  const response=await fetcher(base+path,{method:"GET",headers:{accept:"text/html"},signal:AbortSignal.timeout(5500),redirect:"follow"});
  status=response.status;
  if(response.ok&&(response.headers?.get?.("content-type")||"text/html").includes("text/html")){
   html=(await response.text()).slice(0,450000);
   issues=inspectLandingPage(path,html,status);
   state=issues.length?"needs_attention":"healthy";
  }
 }catch{state="unavailable";}
 await db.prepare("INSERT OR IGNORE INTO ewm_website_checks(id,slot,path,http_status,state,issues_json,checked_at) VALUES(?,?,?,?,?,?,?)")
  .bind(crypto.randomUUID(),slot,path,status||null,state,JSON.stringify(issues),now.toISOString()).run();
 // Routine failures are delegated. Urgent owner interruption needs two confirmed consecutive outages.
 if(state!=="healthy"){
  const key="website:check:"+slot+":"+path;
  await delegated(db,key,"Check "+path+" website and enquiry links",
   "Public "+path+" returned "+(status||"no response")+"; observations: "+issues.join(", ")+". Investigate safely; no public content was automatically changed.",
   "website_growth_check",3,"/crm/agents/",base+path);
  if(WEBSITE_ROUTES.find(x=>x.path===path)?.critical&&state==="unavailable"){
   const prior=await db.prepare("SELECT state FROM ewm_website_checks WHERE path=? AND slot<>? ORDER BY checked_at DESC LIMIT 1").bind(path,slot).first();
   if(prior?.state==="unavailable")await db.prepare("INSERT OR IGNORE INTO ewm_native_agent_jobs(id,agent,title,detail,status,priority,action_href,kind,idempotency_key,source_url,evidence_json) VALUES(?,'website_search',?,?,'waiting_owner',0,'/crm/agents/','critical_site_outage',?,?,?)")
    .bind(crypto.randomUUID(),"Website or enquiry access needs urgent attention",
      "Two consecutive checks cannot reach "+path+". System Steward should investigate hosting immediately. Real customer enquiries may be affected.",
      "site:outage:"+path+":"+slot.slice(0,10),base+path,JSON.stringify({path,consecutive:2,checked_at:now.toISOString()})).run();
  }
 }else{
  await db.prepare("UPDATE ewm_native_agent_jobs SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE status IN ('delegated','waiting_owner') AND kind IN ('website_growth_check','critical_site_outage') AND source_url=?").bind(base+path).run();
 }
 return {path,state,http_status:status||null,issues};
}
async function funnelPulse(db,now,cadence){
 const [current,previous,enquiry,older]=await Promise.all([
  db.prepare("SELECT event_name,SUM(event_count) n FROM anonymous_analytics_daily_counts WHERE event_day>=date('now','-6 days') GROUP BY event_name").all(),
  db.prepare("SELECT event_name,SUM(event_count) n FROM anonymous_analytics_daily_counts WHERE event_day>=date('now','-13 days') AND event_day<date('now','-6 days') GROUP BY event_name").all(),
  db.prepare("SELECT COUNT(DISTINCT enquiry_id) n FROM activity_events WHERE event_type='public_enquiry_received' AND occurred_at>=datetime('now','-7 days')").first(),
  db.prepare("SELECT COUNT(DISTINCT enquiry_id) n FROM activity_events WHERE event_type='public_enquiry_received' AND occurred_at>=datetime('now','-14 days') AND occurred_at<datetime('now','-7 days')").first()
 ]);
 const select=(data,key)=>n((data.results||[]).find(x=>x.event_name===key)?.n);
 const pulse=conversionPulse({starts:select(current,"calculator_start"),completes:select(current,"calculator_complete"),
  assessmentSelections:select(current,"assessment_selected"),publicEnquiries:n(enquiry?.n)});
 const prior=conversionPulse({starts:select(previous,"calculator_start"),completes:select(previous,"calculator_complete"),
  assessmentSelections:select(previous,"assessment_selected"),publicEnquiries:n(older?.n)});
 await db.prepare("INSERT OR IGNORE INTO ewm_website_funnel_snapshots(id,slot,observed_at,current_json,previous_json,search_data_verified) VALUES(?,?,?,?,?,0)")
  .bind(crypto.randomUUID(),cadence.window_key,now.toISOString(),JSON.stringify(pulse),JSON.stringify(prior)).run();
 return {pulse,prior};
}
async function strategicPriority(db,now,cadence,issues,pulse,prior){
 const rows=await db.prepare("SELECT SUM(CASE WHEN lower(verified_facts) LIKE '%baker%' THEN 1 ELSE 0 END) bakeries,SUM(CASE WHEN lower(verified_facts) LIKE '%mechanic%' OR lower(verified_facts) LIKE '%workshop%' THEN 1 ELSE 0 END) workshops,SUM(CASE WHEN sector='industrial' THEN 1 ELSE 0 END) manufacturing,SUM(CASE WHEN sector='club' THEN 1 ELSE 0 END) clubs,SUM(CASE WHEN sector='farm' THEN 1 ELSE 0 END) farms FROM acquisition_prospects WHERE contact_suppressed=0 AND status<>'disqualified'").first();
 const themes=[["bakeries",n(rows?.bakeries)],["mechanical workshops",n(rows?.workshops)],
  ["manufacturing",n(rows?.manufacturing)],["sporting clubs",n(rows?.clubs)],["farms",n(rows?.farms)]]
  .sort((a,b)=>b[1]-a[1]);
 const topic=themes[0]?.[1]>0?themes[0][0]:"Australian business energy bills";
 const next=decideWebsiteFocus({issues,pulse,priorPulse:prior,topic});
 const kind=cadence.weekly_strategy?"weekly":"daily";
 const key="website:"+kind+":"+cadence.day;
 await delegated(db,key,next.title,next.detail+" Coordinate factual topics with National Prospect Intelligence, Knowledge Hub and approved Social. Explain real enquiry outcomes; no unverified SEO claims.",
  "website_growth_strategy",next.priority,"/crm/agents/");
 return {topic,focus:next.kind,priority:next.priority,source_prospect_count:themes[0]?.[1]||0};
}
export async function runWebsiteGrowth(env,now=new Date(),fetcher=fetch){
 if(!env?.DB)return {status:"database_unavailable"};
 const db=env.DB,cadence=melbourneWebsiteCadence(now);
 if(!cadence.monitor)return {status:"outside_active_check_hours"};
 // Recheck guide discovery at the improvement hour so today's full-audit issues influence the priority.
 const routes=(cadence.daily_audit||cadence.daily_improvement)?WEBSITE_ROUTES:WEBSITE_ROUTES.filter(x=>x.critical);
 const checks=[];
 for(const route of routes)checks.push(await siteCheck(db,route.path,now,cadence.window_key,fetcher));
 let pulse=null,prior=null;
 if(cadence.check_funnel){
  const result=await funnelPulse(db,now,cadence);pulse=result.pulse;prior=result.prior;
 }
 let strategy=null;
 if(cadence.weekly_strategy||cadence.daily_improvement){
  const snapshot=await db.prepare("SELECT current_json,previous_json FROM ewm_website_funnel_snapshots ORDER BY observed_at DESC LIMIT 1").first();
  const observed=snapshot?JSON.parse(snapshot.current_json):conversionPulse();
  const before=snapshot?JSON.parse(snapshot.previous_json):null;
  strategy=await strategicPriority(db,now,cadence,checks.flatMap(x=>x.issues.map(issue=>({path:x.path,issue}))),observed,before);
  if(cadence.monthly_review)await delegated(db,"website:monthly:"+cadence.day.slice(0,7),
   "Monthly search traffic and sales-funnel strategy review",
   "Compare first-party public enquiries and check completion with verified Google/Bing sessions and search clicks only when those sources are connected. Decide the next high-intent industry guides, authoritative partnerships and conversion tests. Record measured impacts, avoid claiming rankings or attributable lift without data.",
   "website_monthly_strategy",2,"/crm/agents/");
 }
 return {status:"checked",slot:cadence.window_key,checked_pages:checks.length,issues:checks.filter(x=>x.state!=="healthy").length,
  detailed_audit:cadence.daily_audit,funnel_snapshot:cadence.check_funnel,weekly_strategy:strategy,
  current_funnel:pulse,paid_ai_calls:0,external_sessions_verified:false,public_pages_changed:0,marketing_sent:0};
}
