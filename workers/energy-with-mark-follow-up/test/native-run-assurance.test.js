import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {summarizeNativeRunEvidence} from "../../../functions/native-agent-run-assurance.mjs";
const at=new Date("2026-11-02T01:30:00Z"); // Monday 12:30 pm Melbourne
const item=(agent,slot,started_at,status="completed")=>({agent,slot,started_at,status});
test("Native business manager, prospect intelligence and website checks have independent run evidence",()=>{
 const rows=[
  item("website_search","2026-11-02-12","2026-11-02T01:08:00Z"),
  item("website_search","2026-11-02-11","2026-11-02T00:08:00Z"),
  item("prospect_intelligence","2026-11-02-11","2026-11-02T00:09:00Z"),
  item("business_manager","2026-11-02","2026-11-02T00:05:00Z"),
  item("business_manager","2026-10-30","2026-10-30T01:00:00Z")
 ];
 const result=summarizeNativeRunEvidence(rows,at);
 assert.equal(result.agents.length,3);
 assert.equal(result.agents.find(x=>x.id==="website_search").state,"repeatable_runs_recorded");
 assert.equal(result.agents.find(x=>x.id==="business_manager").state,"repeatable_runs_recorded");
 assert.equal(result.agents.find(x=>x.id==="prospect_intelligence").state,"needs_attention");
 assert.equal(result.agents.find(x=>x.id==="prospect_intelligence").overdue,true);
 assert.equal(result.attention_count,1);
 assert.equal(result.repeatable_count,2);
});
test("Daily native prospect run is not overdue before its 11:20am grace window and stays current all afternoon",()=>{
 const completed=item("prospect_intelligence","2026-11-02-daily-11","2026-11-02T00:15:00Z");
 const before=summarizeNativeRunEvidence([],new Date("2026-11-02T00:10:00Z"));
 assert.equal(before.agents.find(x=>x.id==="prospect_intelligence").overdue,false);
 const after=summarizeNativeRunEvidence([completed],new Date("2026-11-02T05:30:00Z"));
 const prospect=after.agents.find(x=>x.id==="prospect_intelligence");
 assert.equal(prospect.overdue,false);
 assert.equal(prospect.state,"gathering_evidence");
 const missing=summarizeNativeRunEvidence([],new Date("2026-11-02T00:30:00Z"));
 assert.equal(missing.agents.find(x=>x.id==="prospect_intelligence").overdue,true);
});

test("A successful retry cannot inflate completed scheduled windows",()=>{
 const data=summarizeNativeRunEvidence([
  item("website_search","2026-11-02-12-retry1","2026-11-02T01:20:00Z"),
  item("website_search","2026-11-02-12","2026-11-02T01:08:00Z","failed")
 ],at);
 const w=data.agents.find(x=>x.id==="website_search");
 assert.equal(w.completed_windows,1);
 assert.equal(w.failed_windows,0);
 assert.equal(w.state,"gathering_evidence");
});
test("Abandoned running work and lack of records never count as operational",()=>{
 const data=summarizeNativeRunEvidence([
  item("website_search","2026-11-02-12","2026-11-02T01:00:00Z","running")
 ],at);
 assert.equal(data.agents.find(x=>x.id==="website_search").state,"needs_attention");
 assert.equal(data.agents.find(x=>x.id==="business_manager").state,"needs_attention");
 assert.equal(data.repeatable_count,0);
 const early=summarizeNativeRunEvidence([],new Date("2026-11-01T19:00:00Z"));
 assert.equal(early.agents.find(x=>x.id==="website_search").state,"no_evidence");
});
test("Only owner-authenticated native API can show assurance; no fake business outcomes",async()=>{
 const read=async p=>readFile(new URL(p,import.meta.url),"utf8");
 const endpoint=await read("../../../functions/api/crm/native-agents.ts");
 const page=await read("../../../crm/agents/index.html");
 const script=await read("../../../crm/agents/native-run-assurance.mjs");
 assert.match(endpoint,/requireOwner/);
 assert.match(endpoint,/view==="assurance"/);
 assert.match(endpoint,/summarizeNativeRunEvidence/);
 assert.match(endpoint,/business_acceptance:"unverified"/);
 assert.match(page,/id="native-run-assurance"/);
 assert.ok(script.includes("/api/crm/native-agents?view=assurance"));
 assert.doesNotMatch(script,/innerHTML/);
});

test("missed Business Manager work remains visible after the working day",()=>{
 const afterHours=new Date("2026-11-02T06:30:00Z"); // Monday 5:30 pm Melbourne
 const data=summarizeNativeRunEvidence([
  item("business_manager","2026-10-30","2026-10-30T01:00:00Z")
 ],afterHours);
 const manager=data.agents.find(x=>x.id==="business_manager");
 assert.equal(manager.state,"needs_attention");
 assert.equal(manager.overdue,true);
 assert.equal(manager.scheduled_now,false);
});

test("owner view distinguishes live Pages revision from scheduled Worker execution",async()=>{
 const read=async p=>readFile(new URL(p,import.meta.url),"utf8");
 const endpoint=await read("../../../functions/api/crm/native-agents.ts");
 const screen=await read("../../../crm/agents/native-run-assurance.mjs");
 assert.match(endpoint,/live_pages_release:/);
 assert.match(endpoint,/live_pages_branch:/);
 assert.match(endpoint,/native_worker_execution_source:"production_D1_run_records"/);
 assert.match(endpoint,/release_identity_source:"Cloudflare_Pages_runtime_if_available"/);
 assert.match(endpoint,/business_acceptance:"unverified"/);
 assert.match(screen,/Live website revision:/);
 assert.match(screen,/not supplied by hosting/);
 assert.doesNotMatch(screen,/innerHTML/);
});

test("a completed partial website audit does not masquerade as a failed schedule",()=>{
 const data=summarizeNativeRunEvidence([
  item("website_search","2026-11-02-12","2026-11-02T01:12:00Z","partial"),
  item("website_search","2026-11-02-11","2026-11-02T00:12:00Z","completed")
 ],at);
 const site=data.agents.find(x=>x.id==="website_search");
 assert.equal(site.state,"findings_need_attention");
 assert.equal(site.schedule_issue,false);
 assert.equal(site.outcome_attention,true);
 assert.equal(site.overdue,false);
 assert.equal(data.findings_count,1);
});

test("live Worker version is reported only from a recorded Production D1 run",()=>{
 const version="2f9483f4-d680-40ab-8f71-8bcfdd57017b";
 const rows=[
  {...item("website_search","2026-11-02-12","2026-11-02T01:12:00Z"),summary_json:JSON.stringify({runtime_worker_version_id:version})},
  {...item("business_manager","2026-11-02","2026-11-02T00:12:00Z"),summary_json:JSON.stringify({runtime_worker_version_id:"untrusted"})}
 ];
 const data=summarizeNativeRunEvidence(rows,at);
 assert.equal(data.agents.find(x=>x.id==="website_search").running_worker_version_id,version);
 assert.equal(data.agents.find(x=>x.id==="business_manager").running_worker_version_id,null);
 assert.equal(data.agents.find(x=>x.id==="prospect_intelligence").running_worker_version_id,null);
 const malformed=summarizeNativeRunEvidence([{...rows[0],summary_json:"not json"}],at);
 assert.equal(malformed.agents.find(x=>x.id==="website_search").running_worker_version_id,null);
});
test("Worker records its real Cloudflare version without adding a paid service or public endpoint",async()=>{
 const read=async p=>readFile(new URL(p,import.meta.url),"utf8");
 const config=JSON.parse(await read("../wrangler.jsonc"));
 const runner=await read("../src/native-agents.js");
 const endpoint=await read("../../../functions/api/crm/native-agents.ts");
 const screen=await read("../../../crm/agents/native-run-assurance.mjs");
 assert.equal(config.version_metadata.binding,"CF_VERSION_METADATA");
 assert.match(runner,/env\.CF_VERSION_METADATA\?\.id/);
 assert.match(runner,/runtime_worker_version_id:runtimeVersion/);
 assert.match(endpoint,/completed_at,summary_json FROM ewm_native_agent_runs/);
 assert.match(screen,/Worker version that ran:/);
 assert.match(endpoint,/requireOwner/);
});
