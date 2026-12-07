import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {AGENT_ROLES,AGENT_SOURCES,buildAgentOperations,prepareAgentBrief} from "../../functions/ai-agent-policy.mjs";
const policy=readFileSync(new URL("../../functions/ai-agent-policy.mjs",import.meta.url),"utf8");
test("one accountable manager and nine specialists; no duplicate automations or paid APIs",()=>{
 assert.equal(AGENT_ROLES.length,10);assert.equal(new Set(AGENT_ROLES.map(x=>x.id)).size,10);
 assert.ok(AGENT_ROLES.some(x=>x.id==="business-manager"));
 assert.ok(AGENT_ROLES.some(x=>x.id==="website-visibility"));
 assert.ok(AGENT_ROLES.some(x=>x.id==="system-steward"));
 assert.equal(AGENT_SOURCES.length,10);
});
test("source-backed urgent customer task, held content and disabled sources are handled without false zero counts",()=>{
 const now=new Date("2026-10-30T02:00:00Z");
 const sample={
 customers:{ok:true,rows:[{id:"e-1",status:"new",stage:"enquiry_received",next_action_at:"2026-10-25T03:00:00Z"},{id:"old",status:"closed",stage:"closed",next_action_at:"2026-10-20T01:00:00Z"}]},
 assessments:{ok:true,rows:[{id:"r-1",enquiry_id:"e-1",report_status:"owner_review",bill_count:1,created_at:"2026-10-29T00:00:00Z"}]},
 social:{ok:true,rows:[{id:"batch-1",status:"pending_owner_approval"}]},
 prospects:{ok:false,rows:[]},knowledge:{ok:true,rows:[{id:"lib-abc"}]},mail:{ok:true,rows:[]},
 proposals:{ok:true,rows:[{id:"proposal-1"}]},finance:{ok:true,rows:[]},website:{ok:true,rows:[]},integrations:{ok:true,rows:[]}};
 const result=buildAgentOperations(sample,now);
 assert.equal(result.summary.urgent,1);assert.equal(result.summary.unavailable_sources,1);
 assert.equal(result.queue.length,5);
 assert.ok(result.queue.some(x=>x.agent==="system-steward"&&x.source==="diagnostics"));
 assert.equal(result.source_state.prospects,"unavailable");
 assert.ok(result.queue.every(x=>x.status==="suggested_not_executed"&&!x.external_action_authorized));
 assert.ok(result.queue.every(x=>x.href.startsWith("/crm/")));
 assert.equal(result.execution.customer_sends,0);
 const brief=prepareAgentBrief(result.queue[0],now);
 assert.ok(!JSON.stringify(brief).includes("e-1"));
 assert.ok(!JSON.stringify(brief).includes("source_id"));
 assert.deepEqual(brief.permitted,["research","draft_internal_recommendation","identify_evidence_gaps"]);
});
test("social reconciliation is one evidence-backed task and disappears when shared readbacks are complete",()=>{
 const sources=Object.fromEntries(AGENT_SOURCES.map(x=>[x,{ok:true,rows:[],truncated:false}]));
 sources.social.rows=[
  {id:"pending-1",status:"pending_owner_approval"},
  {id:"approved-1",status:"approved_pending_handoff",reported_provider_receipts:1,verified_provider_readbacks:0},
  {id:"approved-2",status:"handoff_pending",reported_provider_receipts:2,verified_provider_readbacks:1},
  {id:"reported-1",status:"reported_unverified",reported_provider_receipts:1,verified_provider_readbacks:0}
 ];
 const social=buildAgentOperations(sources,new Date("2026-11-09T00:00:00Z")).queue.filter(x=>x.source==="social");
 assert.equal(social.filter(x=>x.title==="Reconcile social provider results").length,1);
 assert.equal(social.filter(x=>x.title==="Review exact social batch").length,1);
 const reconciliation=social.find(x=>x.id==="social:reconciliation");
 assert.ok(reconciliation);
 assert.match(reconciliation.detail,/Social receipt reconciliation is unavailable/);
 assert.match(reconciliation.href,/\/crm\/social\/#view=work/);
 assert.equal(reconciliation.external_action_authorized,false);
 sources.social_reconciliation={verified:true,raw_receipt_records:4,unique_scheduled_posts:4,
  provider_confirmed_schedules:4,schedules_awaiting_provider_readback:0,provider_ids_verified:0,
  owner_reported_ids_unverified:2,provider_ids_not_supplied:2,publications_confirmed:0,
  published_reports_unverified:0,schedules_past_time_without_publication_confirmation:0};
 const complete=buildAgentOperations(sources,new Date("2026-11-09T00:00:00Z")).queue.filter(x=>x.source==="social");
 assert.equal(complete.filter(x=>x.id==="social:reconciliation").length,0);
 sources.social_reconciliation.schedules_awaiting_provider_readback=1;
 const incomplete=buildAgentOperations(sources,new Date("2026-11-09T00:00:00Z")).queue.find(x=>x.id==="social:reconciliation");
 assert.match(incomplete.detail,/4 raw Work receipt record\(s\) represent 4 unique scheduled post\(s\)/);
 assert.match(incomplete.detail,/1 schedule\(s\) still need a provider readback/);
 assert.match(incomplete.detail,/2 owner-reported ID\(s\) remain unverified/);
});
test("owner signed read-only endpoint and one existing Today navigation",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/agent-operations.ts",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../../crm/agents/agents.js",import.meta.url),"utf8");
 const home=readFileSync(new URL("../../crm/index.html",import.meta.url),"utf8");
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/Promise\.allSettled/);
 assert.doesNotMatch(api,/\.run\(|\.batch\(|INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM|CREATE TABLE/i);
 assert.match(home,/\/crm\/agents\//);
 assert.match(ui,/privacy-safe AI brief/);
 assert.match(ui,/no customer identity|No customer identity/i);
 assert.doesNotMatch(ui,/method:"POST"/);
});

test("website visibility role links to the public Knowledge Hub, not the CRM fallback",()=>{
 const app=readFileSync(new URL("../../crm/agents/agents.js",import.meta.url),"utf8");
 assert.match(app,/\(\?:crm\|learn\)/);
 assert.ok(AGENT_ROLES.find(x=>x.id==="website-visibility").entry.startsWith("/learn/"));
});

test("proposal, finance, website and integration specialists surface evidence-backed work rather than zero activity",()=>{
 const now=new Date("2026-10-30T00:00:00.000Z");
 const initial=Object.fromEntries(AGENT_SOURCES.map(x=>[x,{ok:true,rows:[],truncated:false}]));
 initial.proposals.rows=[{id:"customer-record",created_at:"2026-10-15T00:00:00Z"}];
 initial.finance.rows=[{id:"finance-case",created_at:"2026-10-29T00:00:00Z"}];
 initial.website.rows=[{id:"funnel-last-30-days",calculator_starts:11,calculator_completions:4,assessment_selections:1}];
 initial.integrations.rows=[{id:"lark-mail",status:"connected",ready_for_attempt:true,last_synced_at:"2026-10-20T00:00:00Z"},
  {id:"google-calendar",status:"not_connected",ready_for_attempt:false,ready_for_booking_attempt:false,last_error_code:"auth_pending"}];
 const result=buildAgentOperations(initial,now);
 assert.equal(result.agents.length,10);
 for(const role of ["proposal-installation","finance-performance","system-steward"])
  assert.ok(result.queue.some(x=>x.agent===role),role);
 assert.equal(result.queue.filter(x=>x.source==="integrations").length,2);
 assert.equal(result.source_state.website,"read_success");
 assert.equal(result.queue.some(x=>x.source==="website"),false,
  "The scheduled Website & Search Agent owns routine analytics; anonymous counters are not an owner action.");
 assert.ok(result.queue.every(x=>x.external_action_authorized===false));
 const brief=prepareAgentBrief(result.queue.find(x=>x.source==="finance"),now);
 assert.ok(!JSON.stringify(brief).includes("finance-case"));
 assert.ok(!JSON.stringify(brief).includes("customer-record"));
});
test("new native agent sources read only actual records; proposal versions and payments never inferred",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/agent-operations.ts",import.meta.url),"utf8");
 assert.match(api,/proposal_lifecycle_recorded/);
 assert.match(api,/customer_acceptance_recorded/);
 assert.match(api,/commission_payment_reconciled/);
 assert.match(api,/anonymous_analytics_daily_counts/);
 assert.match(api,/lark_mail_connection/);
 assert.match(api,/google_calendar_connection/);
 assert.match(api,/loadSocialReceiptReconciliation/);
 assert.match(api,/provider_readback_verified/);
 assert.match(api,/CASE WHEN json_valid/);
 assert.doesNotMatch(api,/\.run\(|INSERT INTO|CREATE TABLE/);
});

test("assessment agent covers bill intake, reviewed facts, handoff, owner approval and excludes test PDF",()=>{
 const now=new Date("2026-10-30T00:00:00.000Z");
 const src=Object.fromEntries(AGENT_SOURCES.map(x=>[x,{ok:true,rows:[],truncated:false}]));
 src.assessments.rows=[
  {id:"bill-a",enquiry_id:"bill-a",bill_count:1},
  {id:"facts-b",enquiry_id:"facts-b",bill_count:1,owner_checked_facts:1},
  {id:"handoff-c",enquiry_id:"handoff-c",bill_count:1,owner_checked_facts:1,handoff_prepared:1},
  {id:"pdf-d",enquiry_id:"pdf-d",report_status:"owner_review",bill_count:1},
  {id:"synthetic-e",enquiry_id:"synthetic-e",report_status:"owner_review",bill_count:1,synthetic_report:1},
  {id:"approved-f",enquiry_id:"approved-f",report_status:"approved",bill_count:1},
  {id:"rejected-g",enquiry_id:"rejected-g",report_status:"rejected",bill_count:1}
 ];
 const model=buildAgentOperations(src,now);
 const a=model.queue.filter(x=>x.agent==="energy-assessment");
 assert.equal(a.length,7);
 for(const [id,fragment] of [["bill-a","electricity bill"],["facts-b","owner-checked"],["handoff-c","ChatGPT"],
   ["pdf-d","returned customer assessment"],["synthetic-e","synthetic"],["approved-f","delivery"],["rejected-g","revised"]])
   assert.match(a.find(x=>x.id==="assessments:"+id).title,new RegExp(fragment,"i"));
 assert.equal(a.find(x=>x.id==="assessments:synthetic-e").approval,"synthetic_report_not_deliverable");
 assert.ok(a.every(x=>x.href.includes("focus_enquiry=")));
});
test("a missing connection row or scope failure becomes a real System Steward diagnostic",()=>{
 const src=Object.fromEntries(AGENT_SOURCES.map(x=>[x,{ok:true,rows:[],truncated:false}]));
 src.integrations.rows=[
  {id:"lark-mail",status:"not_connected",ready_for_attempt:false,readiness_reason:"Lark mailbox not connected",last_synced_at:null},
  {id:"google-calendar",status:"connected",ready_for_attempt:true,ready_for_booking_attempt:false,readiness_reason:"Booking scope missing"}
 ];
 const m=buildAgentOperations(src,new Date("2026-10-30T00:00:00Z"));
 assert.equal(m.queue.filter(x=>x.source==="integrations").length,2);
 assert.ok(m.queue.find(x=>x.id==="integrations:google-calendar").detail.includes("booking permission"));
 const source=readFileSync(new URL("../../functions/api/crm/agent-operations.ts",import.meta.url),"utf8");
 assert.match(source,/LEFT JOIN lark_mail_connection/);
 assert.match(source,/LEFT JOIN google_calendar_connection/);
 assert.match(source,/recordedLarkHealth/);
 assert.match(source,/recordedCalendarHealth/);
 assert.match(source,/owner_bill_source_facts_reviewed/);
 assert.match(source,/synthetic_test_marker/);
 assert.doesNotMatch(source,/\.run\(|\.batch\(|INSERT INTO|CREATE TABLE/);
});


test("synthetic audit enquiry does not create genuine customer or assessment priorities",()=>{
 const now=new Date("2026-11-10T01:00:00Z");
 const src=Object.fromEntries(AGENT_SOURCES.map(x=>[x,{ok:true,rows:[],truncated:false}]));
 src.customers.rows=[
  {id:"audit-id",reference:"EWM-F3DC2B4174",name:"EWM-AUDIT-TEST-001",status:"new",stage:"enquiry_received",next_action_at:"2026-11-07T09:58:00Z"},
  {id:"real-id",reference:"EWM-REAL-001",name:"Real club",status:"new",stage:"enquiry_received",next_action_at:"2026-11-09T09:58:00Z"}
 ];
 src.assessments.rows=[
  {id:"audit-id",enquiry_id:"audit-id",reference:"EWM-F3DC2B4174",name:"EWM-AUDIT-TEST-001",report_status:"rejected",bill_count:1},
  {id:"real-id",enquiry_id:"real-id",reference:"EWM-REAL-001",name:"Real club",report_status:"rejected",bill_count:1}
 ];
 const model=buildAgentOperations(src,now);
 assert.equal(model.queue.filter(x=>x.source==="customers").length,1);
 assert.equal(model.queue.filter(x=>x.source==="assessments").length,1);
 assert.ok(model.queue.every(x=>!JSON.stringify(x).includes("EWM-AUDIT-TEST-001")));
 assert.ok(model.queue.some(x=>x.id==="customers:real-id"));
 assert.ok(model.queue.some(x=>x.id==="assessments:real-id"));
 const paths=["../../functions/api/crm/agent-operations.ts","../../functions/api/crm/today-summary.ts",
  "../../functions/api/crm/assessment-activation.ts","../../functions/api/crm/customer-work.ts"];
 for(const path of paths){
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(source,/EWM-AUDIT-TEST-%/);
  assert.match(source,/COALESCE\((?:\w+\.)?name,''\) NOT LIKE 'EWM-AUDIT-TEST-%'/);
 }
});
