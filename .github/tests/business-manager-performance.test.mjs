import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {businessManagerScorecard} from "../../functions/business-manager-scorecard.mjs";
import {melbourneDayBounds} from "../../functions/api/crm/today-summary-policy.mjs";
import {reconcileManagerSupplyJobs} from "../../workers/energy-with-mark-follow-up/src/native-agents.js";
const GENERAL="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506";
const GAMEON="f6b74e38-48ae-472e-94ac-e4e8075f4102";
function dbTest(){
 const raw=new DatabaseSync(":memory:");
 raw.exec([
 "CREATE TABLE acquisition_campaigns(id TEXT PRIMARY KEY,name TEXT,status TEXT)",
 "CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,campaign_id TEXT,status TEXT,contact_suppressed INTEGER,contact_basis TEXT,sector TEXT DEFAULT 'business',contact_address_source_url TEXT,contact_expectation_evidence TEXT,source_checked_at TEXT,created_at TEXT)",
 "CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY,campaign_id TEXT,prospect_id TEXT,status TEXT,body_sha256 TEXT,created_by TEXT,created_at TEXT,eligibility_snapshot_json TEXT)",
 "CREATE TABLE acquisition_outreach_deliveries(draft_id TEXT,status TEXT)",
 "CREATE TABLE acquisition_events(idempotency_key TEXT,event_type TEXT,created_by TEXT,details_json TEXT)",
 "CREATE TABLE ewm_campaign_autopilot(campaign_id TEXT,status TEXT,expires_at TEXT,template_version TEXT,sector TEXT)",
 "CREATE TABLE ewm_native_agent_jobs(id TEXT PRIMARY KEY,agent TEXT,title TEXT,detail TEXT,status TEXT,priority INTEGER,action_href TEXT,kind TEXT,idempotency_key TEXT UNIQUE,evidence_json TEXT,updated_at TEXT)",
 "CREATE TABLE ewm_knowledge_findings(id TEXT PRIMARY KEY)"
 ].join(";")+";");
 raw.prepare("INSERT INTO acquisition_campaigns VALUES (?,?,'active')").run(GENERAL,"General Business");
 raw.prepare("INSERT INTO acquisition_campaigns VALUES (?,?,'active')").run(GAMEON,"Game On");
 const db={prepare(sql){
  const statement=raw.prepare(sql);
  return {first:async()=>statement.get(),bind(...vals){return {
   first:async()=>statement.get(...vals),
   all:async()=>({results:statement.all(...vals)}),
   run:async()=>({meta:{changes:statement.run(...vals).changes}})
  }}};
 }};
 return {db,raw};
}
test("manager differentiates qualified raw prospects from unique release-backed candidates",async()=>{
 const {db,raw}=dbTest();const now=new Date(),p=crypto.randomUUID(),draft=crypto.randomUUID(),digest="a".repeat(64);
 // Keep this synthetic same-day row inside the Melbourne reporting period, including just after midnight.
 const earlier=new Date(Math.max(Date.parse(melbourneDayBounds(now).start),now.getTime()-30*60000)).toISOString();
 raw.prepare("INSERT INTO acquisition_prospects (id,campaign_id,status,contact_suppressed,contact_basis,contact_address_source_url,contact_expectation_evidence,source_checked_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)").run(p,GENERAL,"qualified",0,"verified_business_relevance","https://official.example/a","Verified role",earlier,earlier);
 raw.prepare("INSERT INTO acquisition_outreach_drafts VALUES (?,?,?,?,?,?,?,?)").run(draft,GENERAL,p,"review_ready",digest,"system:chatgpt-qualified-handoff",earlier,"{}");
 raw.prepare("INSERT INTO acquisition_events VALUES (?,'draft_prepared',?,?)").run("draft-release:"+draft,"system:chatgpt-qualified-handoff",JSON.stringify({body_sha256:digest,review_action:"upstream_owner_authorized_release"}));
 const p2=crypto.randomUUID(),d2=crypto.randomUUID();
 raw.prepare("INSERT INTO acquisition_prospects (id,campaign_id,status,contact_suppressed,contact_basis,contact_address_source_url,contact_expectation_evidence,source_checked_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)").run(p2,GAMEON,"qualified",0,"verified_business_relevance","https://official.example/b","Verified role",earlier,earlier);
 raw.prepare("INSERT INTO acquisition_outreach_drafts VALUES (?,?,?,?,?,?,?,?)").run(d2,GAMEON,p2,"review_ready",digest,"system:chatgpt-gameon-preview",earlier,"{}");
 raw.prepare("INSERT INTO ewm_knowledge_findings VALUES (?)").run("legacy-seed-no-live-source");
 raw.prepare("INSERT INTO ewm_knowledge_findings VALUES (?)").run("intel-verified-official-excerpt");
 const x=await businessManagerScorecard(db,now);
 assert.equal(x.melbourne_day.length,10);
 assert.equal(x.current_source_linked_findings,1,"historical/seed entries must not inflate live intelligence");
 assert.equal(x.campaign_supply[0].newly_qualified_today,1);
 assert.equal(x.campaign_supply[0].newly_released_today,1);
 assert.equal(x.campaign_supply[0].released_unsent_backlog,1);
 assert.equal(x.campaign_supply[1].newly_qualified_today,1);
 assert.equal(x.campaign_supply[1].newly_released_today,0);
 assert.equal(x.campaign_supply[1].released_unsent_backlog,0);
 assert.equal(x.limits_unchanged.rolling_send_attempt_cap,20);
 assert.equal(x.largest_supply_shortfall,"Game On");
 raw.close();
});
test("manager creates stable internal follow-through jobs and closes proven supply target",async()=>{
 const {db,raw}=dbTest(),now=new Date();
 let pulse={observed_at:now.toISOString(),melbourne_day:"2026-11-13",
  campaign_supply:[{id:GENERAL,label:"General Business",status:"active",shortfall_today:1,newly_released_today:9,released_unsent_backlog:20},
   {id:GAMEON,label:"Game On",status:"active",shortfall_today:9,newly_released_today:1,released_unsent_backlog:0}]};
 assert.equal((await reconcileManagerSupplyJobs(db,pulse)).created,2);
 assert.equal((await reconcileManagerSupplyJobs(db,pulse)).created,0);
 assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM ewm_native_agent_jobs").get().n,2);
 pulse={...pulse,campaign_supply:pulse.campaign_supply.map(x=>({...x,shortfall_today:0,newly_released_today:10}))};
 const next=await reconcileManagerSupplyJobs(db,pulse);
 assert.equal(next.completed,2);
 assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM ewm_native_agent_jobs WHERE status='completed'").get().n,2);
 raw.close();
});

test("equal daily shortages prioritise the campaign with less usable reserve",async()=>{
 const {db,raw}=dbTest(),now=new Date(),p=crypto.randomUUID(),d=crypto.randomUUID();
 const prior=new Date(now.getTime()-2*86400000).toISOString(),hash="b".repeat(64);
 raw.prepare("INSERT INTO acquisition_prospects (id,campaign_id,status,contact_suppressed,contact_basis,contact_address_source_url,contact_expectation_evidence,source_checked_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
  .run(p,GENERAL,"qualified",0,"verified_business_relevance","https://official.example/older","Verified role",prior,prior);
 raw.prepare("INSERT INTO acquisition_outreach_drafts VALUES (?,?,?,?,?,?,?,?)")
  .run(d,GENERAL,p,"review_ready",hash,"system:chatgpt-qualified-handoff",prior,"{}");
 raw.prepare("INSERT INTO acquisition_events VALUES (?,'draft_prepared',?,?)")
  .run("draft-release:"+d,"system:chatgpt-qualified-handoff",JSON.stringify({body_sha256:hash,review_action:"upstream_owner_authorized_release"}));
 const x=await businessManagerScorecard(db,now);
 assert.deepEqual(x.campaign_supply.map(c=>c.shortfall_today),[10,10]);
 assert.deepEqual(x.campaign_supply.map(c=>c.released_unsent_backlog),[1,0]);
 assert.equal(x.largest_supply_shortfall,"Game On");
 raw.close();
});

test("owner scorecard shows the verified research priority and preserves mail eligibility warnings",()=>{
 const ui=readFileSync(new URL("../../crm/business/manager-priorities.mjs",import.meta.url),"utf8");
 assert.match(ui,/Research priority:/);
 assert.match(ui,/p\.largest_supply_shortfall/);
 assert.match(ui,/Previous unsent drafts in reserve:/);
 assert.match(ui,/final recipient, permission, suppression and sending checks/);
 assert.doesNotMatch(ui,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
});
