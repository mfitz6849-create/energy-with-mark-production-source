import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {inspectNativeScheduleHealth} from "../src/native-schedule-steward.js";
const at=new Date("2026-11-02T00:30:00Z"); // Monday 11:30 am Melbourne
const record=(agent,slot,started_at,status="completed")=>({agent,slot,started_at,status});
test("System Steward delegates a missed hourly slot without interrupting the owner or sending mail",async()=>{
 const statements=[];
 const rows=[
  record("website_search","2026-11-02-11","2026-11-02T00:15:00Z"),
  record("website_search","2026-11-02-10","2026-11-01T23:15:00Z"),
  record("prospect_intelligence","2026-11-01-daily-11","2026-11-01T00:15:00Z"),
  record("business_manager","2026-11-02","2026-11-02T00:30:00Z","running")
 ];
 const db={prepare(sql){statements.push(sql);return {
  bind(){return this;},
  async all(){return {results:rows};},
  async first(){return null;},
  async run(){return {meta:{changes:1}};}
 };}};
 const result=await inspectNativeScheduleHealth({DB:db},at);
 assert.equal(result.status,"completed");
 assert.equal(result.issues,1);
 assert.equal(result.internal_repairs_created,1);
 assert.equal(result.customer_messages_sent,0);
 assert.ok(statements.some(x=>x.includes("'system_steward'")&&x.includes("'delegated'")));
 assert.ok(statements.every(x=>!x.includes("lark_mail_send_attempts")));
});
test("System Steward closes its own repairs after the native schedule recovers",async()=>{
 const statements=[];
 const rows=[
  record("website_search","2026-11-02-11","2026-11-02T00:15:00Z"),
  record("prospect_intelligence","2026-11-02-daily-11","2026-11-02T00:20:00Z"),
  record("business_manager","2026-11-02","2026-11-02T00:30:00Z","running")
 ];
 const db={prepare(sql){statements.push(sql);return {
  bind(){return this;},async all(){return {results:rows};},
  async first(){return null;},
  async run(){return {meta:{changes:1}};}
 };}};
 const r=await inspectNativeScheduleHealth({DB:db},at);
 assert.equal(r.issues,0);
 assert.equal(r.internal_repairs_created,0);
 assert.ok(statements.some(x=>x.includes("SET status='completed'")));
});
test("Scheduler health monitoring never certifies real customer transactions",async()=>{
 const businessManager=await readFile(new URL("../src/native-agents.js",import.meta.url),"utf8");
 const worker=await readFile(new URL("../src/index.js",import.meta.url),"utf8");
 assert.doesNotMatch(businessManager,/inspectNativeScheduleHealth\(env,now\)/);
 assert.ok(worker.includes('import {inspectNativeScheduleHealth}')&&worker.includes('native-schedule-steward.js'));
 assert.ok(worker.includes(".then(()=>inspectNativeScheduleHealth(env,new Date()))"));
 assert.ok(worker.indexOf("const nativeWatchdog=nativeWork")<worker.indexOf("const firstSixSeed="));
 assert.ok(worker.includes("await nativeWatchdog;"));
 assert.ok(worker.includes("ewm_native_schedule_watchdog_failed"));
 const steward=await readFile(new URL("../src/native-schedule-steward.js",import.meta.url),"utf8");
 assert.ok(steward.includes("customer_messages_sent:0"));
 assert.ok(steward.includes("source:\"production_d1_native_run_records\""));
});

test("An in-flight run never closes an unresolved repair without completed evidence",async()=>{
 const statements=[];
 const rows=[
  record("website_search","2026-11-02-11","2026-11-02T00:15:00Z"),
  record("prospect_intelligence","2026-11-02-daily-11","2026-11-02T00:20:00Z"),
  record("business_manager","2026-11-02","2026-11-02T00:30:00Z","running")
 ];
 const db={prepare(sql){let params=[];return {
  bind(...args){params=args;return this;},
  async all(){return {results:rows};},async first(){return null;},
  async run(){statements.push({sql,params});return {meta:{changes:1}};}
 };}};
 await inspectNativeScheduleHealth({DB:db},at);
 assert.equal(statements.some(x=>x.sql.includes("SET status='completed'")&&x.params.includes("native_schedule:business_manager")),false);
});
test("A second same-day failure reopens its original durable delegated repair",async()=>{
 const queries=[],rows=[
  record("website_search","2026-11-02-11","2026-11-02T00:15:00Z"),
  record("prospect_intelligence","2026-11-01-daily-11","2026-11-01T00:15:00Z"),
  record("business_manager","2026-11-02","2026-11-02T00:30:00Z","running")
 ];
 const db={prepare(sql){let args=[];return {
  bind(...p){args=p;return this;},async all(){return {results:rows};},async first(){return null;},
  async run(){queries.push({sql,args});
   return {meta:{changes:sql.includes("INSERT OR IGNORE")?0:1}};
  }
 };}};
 const r=await inspectNativeScheduleHealth({DB:db},at);
 assert.equal(r.issues,1);
 assert.equal(r.internal_repairs_created,1);
 assert.ok(queries.some(x=>x.sql.includes("SET status='delegated'")&&x.args.includes("native_schedule:prospect_intelligence")));
});

test("a completed partial website run is handed to the specialist, not raised as a scheduler outage",async()=>{
 const t=new Date("2026-11-02T00:30:00Z");
 const rows=[
  record("website_search","2026-11-02-11","2026-11-02T00:15:00Z","partial"),
  record("prospect_intelligence","2026-11-02-daily-11","2026-11-02T00:20:00Z","completed"),
  record("business_manager","2026-11-02","2026-11-02T00:30:00Z","running")
 ];
 const sql=[];
 const db={prepare(q){sql.push(q);return {
  bind(){return this;},async all(){return {results:rows};},
  async first(){return null;},async run(){return {meta:{changes:1}};}
 };}};
 const r=await inspectNativeScheduleHealth({DB:db},t);
 assert.equal(r.issues,0);
 assert.equal(r.specialist_findings,1);
 assert.equal(r.internal_repairs_created,0);
 assert.ok(!sql.some(q=>q.includes("INSERT OR IGNORE INTO ewm_native_agent_jobs")));
 assert.ok(sql.some(q=>q.includes("SET status='completed'")));
});
