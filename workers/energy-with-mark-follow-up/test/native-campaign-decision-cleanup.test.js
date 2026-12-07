import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {syncCampaignOwnerDecisions} from "../src/native-agents.js";
test("Business Manager closes stale campaign approvals and updates only real pending decisions",async()=>{
 const calls=[],previous=[{id:"old-task",idempotency_key:"campaign-review:already-approved"}];
 const db={prepare(sql){let params=[];return {
  bind(...p){params=p;return this;},
  async all(){return {results:previous};},
  async run(){calls.push({sql,params});return {meta:{changes:1}};}
 };}};
 const next=[{key:"campaign-review:still-pending",title:"Review first campaign emails: Test",
   detail:"2 messages await approval."}];
 const result=await syncCampaignOwnerDecisions(db,"campaign_approval",next);
 assert.deepEqual(result,{open:1,closed:1});
 assert.ok(calls.some(x=>x.sql.includes("SET status='completed'")&&x.params[0]==="old-task"));
 assert.ok(calls.some(x=>x.sql.includes("INSERT OR IGNORE INTO ewm_native_agent_jobs")&&x.params.includes("campaign-review:still-pending")));
 assert.ok(calls.some(x=>x.sql.includes("SET status='waiting_owner'")&&x.params.includes("campaign-review:still-pending")));
 assert.ok(calls.every(x=>!x.sql.includes("acquisition_outreach_deliveries")&&!x.sql.includes("mail:user_mailbox.message:send")));
});
test("When no campaign action remains, only old owner alerts are closed",async()=>{
 const sql=[];
 const db={prepare(s){sql.push(s);return{bind(){return this;},
  async all(){return {results:[{id:"old-pause",idempotency_key:"paused-campaign:test"}]};},
  async run(){return {meta:{changes:1}};}
 };}};
 const r=await syncCampaignOwnerDecisions(db,"campaign_paused",[]);
 assert.deepEqual(r,{open:0,closed:1});
 assert.equal(sql.filter(x=>x.includes("INSERT OR IGNORE")).length,0);
});
test("The manager checks all matching campaigns before dismissing owner tasks",async()=>{
 const s=await readFile(new URL("../src/native-agents.js",import.meta.url),"utf8");
 assert.ok(s.includes("GROUP BY c.id,c.name"));
 assert.ok(s.includes("syncCampaignOwnerDecisions(db,\"campaign_approval\",review)"));
 assert.ok(s.includes("syncCampaignOwnerDecisions(db,\"campaign_paused\",hold)"));
 assert.ok(s.includes("resolved_old_campaign_decisions"));
});
