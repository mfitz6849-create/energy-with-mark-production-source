import test from "node:test";
import assert from "node:assert/strict";
import {EWM_DEPARTMENTS,agentActionRisk} from "../../../functions/native-expert-policy.mjs";
import {runDepartmentExperts} from "../src/department-agents.js";
import {inspectSystemHealth} from "../src/system-steward.js";
test("all ten specialist roles have a business section and routine authority",()=>{
 assert.equal(EWM_DEPARTMENTS.length,10);
 assert.equal(new Set(EWM_DEPARTMENTS.map(x=>x.id)).size,10);
 assert.ok(EWM_DEPARTMENTS.every(x=>x.section.startsWith("/crm/")));
 assert.equal(agentActionRisk("research_public").owner_approval,false);
 assert.equal(agentActionRisk("spend_money").owner_approval,true);
 assert.equal(agentActionRisk("send_approved_campaign").level,"conditional");
});
test("department agents create bounded internal jobs and never contact customers",async()=>{
 const statements=[];
 const db={prepare(sql){statements.push(sql);return {
  bind(){return this;},
  first:async()=>({n:1}),
  run:async()=>({meta:{changes:1}})
 };}};
 const r=await runDepartmentExperts({DB:db},new Date("2026-11-01T22:30:00Z"));
 assert.equal(r.status,"completed");
 assert.equal(r.departments_covered,10);
 assert.equal(r.checks_reviewed,7);
 assert.equal(r.outbound_messages_sent,0);
 assert.equal(r.owner_approvals_bypassed,0);
 assert.ok(statements.every(x=>!x.includes("mail:user_mailbox.message:send")));
});
test("steward automatically closes recovered provider issues",async()=>{
 const sql=[];const db={prepare(x){sql.push(x);return {
  bind(){return this;},first:async()=>({status:"connected"}),run:async()=>({meta:{changes:1}})
 };}};
 const result=await inspectSystemHealth({DB:db},new Date("2026-11-01T22:30:00Z"));
 assert.equal(result.findings.length,0);
 assert.ok(sql.some(x=>x.includes("status='completed'")));
});

test("routine issues close automatically once source counts reach zero",async()=>{
 const sql=[];
 const db={prepare(q){sql.push(q);return {bind(){return this;},first:async()=>({n:0}),run:async()=>({meta:{changes:1}})};}};
 const result=await runDepartmentExperts({DB:db},new Date("2026-11-01T22:30:00Z"));
 assert.equal(result.status,"completed");
 assert.equal(result.internal_jobs_created,0);
 assert.equal(sql.filter(q=>q.includes("status='completed'")).length,7);
});

test("department work stays a single open item with refreshed evidence",async()=>{
 const statements=[],changes=[];
 const db={prepare(sql){
  statements.push(sql);let params=[];
  return {
   bind(...x){params=x;return this;},
   async first(){return sql.startsWith("SELECT id FROM ewm_native_agent_jobs")?{id:"open-item"}:{n:3};},
   async run(){changes.push({sql,params});return {meta:{changes:1}};}
  };
 }};
 const r=await runDepartmentExperts({DB:db},new Date("2026-11-02T00:00:00Z"));
 assert.equal(r.status,"completed");
 assert.equal(r.internal_jobs_created,0);
 assert.equal(changes.filter(x=>x.sql.includes("SET detail=?")).length,7);
 assert.ok(statements.every(x=>!x.includes("lark_mail_send_attempts")));
});

test("proposal and commission specialist jobs exclude already-resolved milestones",async()=>{
 const sql=[];
 const db={prepare(statement){sql.push(statement);return {
  bind(){return this;},
  first:async()=>({n:0}),
  run:async()=>({meta:{changes:1}})
 };}};
 await runDepartmentExperts({DB:db},new Date("2026-11-02T00:00:00Z"));
 assert.ok(sql.some(x=>x.includes("customer_acceptance_recorded")&&x.includes("NOT EXISTS")));
 assert.ok(sql.some(x=>x.includes("commission_payment_reconciled")&&x.includes("NOT EXISTS")));
 assert.ok(!sql.some(x=>x.includes("COUNT(*) n FROM activity_events WHERE event_type='proposal_lifecycle_recorded'")));
});
