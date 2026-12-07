import {readFile} from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import {NATIVE_AGENT_SCHEMA} from "../../../functions/native-agent-schema.mjs";
import {GAME_ON,agentSlot,opportunityCandidates} from "../../../functions/native-agent-policy.mjs";
import {claimNativeAgentRun} from "../src/native-agents.js";
test("native agents have an additive schema",()=>{
 assert.equal(NATIVE_AGENT_SCHEMA.length,12);
 assert.ok(NATIVE_AGENT_SCHEMA.every(x=>x.startsWith("CREATE ")));
});
test("grant remains future and campaign ideas require approval",()=>{
 assert.equal(GAME_ON.status,"upcoming");
 assert.match(GAME_ON.summary,/not currently open/);
 assert.ok(opportunityCandidates({clubs:5}).every(x=>x.approved===false));
});
test("Melbourne workday cadence",()=>{
 assert.ok(agentSlot("business_manager",new Date("2026-11-01T21:30:00Z")));
 assert.equal(agentSlot("business_manager",new Date("2026-10-31T22:00:00Z")),null);
 assert.equal(agentSlot("business_manager",new Date("2026-11-02T05:45:00Z")),null);
 assert.ok(agentSlot("business_manager",new Date("2026-11-02T05:30:00Z")));
});
test("costly native prospect rollup runs only once daily after D1's Melbourne 11am reset",()=>{
 assert.equal(agentSlot("prospect_intelligence",new Date("2026-11-02T23:30:00Z")),null); // 10:30 AEDT
 assert.equal(agentSlot("prospect_intelligence",new Date("2026-11-03T00:00:00Z")),"2026-11-03-daily-11"); // 11am AEDT
 assert.equal(agentSlot("prospect_intelligence",new Date("2026-11-03T00:45:00Z")),"2026-11-03-daily-11");
 assert.equal(agentSlot("prospect_intelligence",new Date("2026-11-03T01:00:00Z")),null); // midday
 assert.equal(agentSlot("prospect_intelligence",new Date("2026-11-03T11:00:00Z")),null); // 10pm
});

test("website search runs hourly during monitored Melbourne hours, not once weekly",()=>{
 assert.equal(agentSlot("website_search",new Date("2026-11-01T20:10:00Z")),"2026-11-02-07");
 assert.equal(agentSlot("website_search",new Date("2026-11-01T22:10:00Z")),"2026-11-02-09");
 assert.equal(agentSlot("website_search",new Date("2026-11-01T11:10:00Z")),null);
});

test("failed native slot retries once without repeating completed or in-flight work",async()=>{
 const entries=new Map();
 const db={prepare(sql){
  let args=[];
  return {
   bind(...values){args=values;return this;},
   async run(){
    const [,agent,slot]=args,key=agent+":"+slot;
    if(entries.has(key))return {meta:{changes:0}};
    entries.set(key,{status:"running"});return {meta:{changes:1}};
   },
   async first(){return entries.get(args[0]+":"+args[1])||null;}
  };
 }};
 const t=new Date("2026-11-02T00:00:00Z");
 const slot="2026-11-02-11",name="website_search";
 assert.equal((await claimNativeAgentRun(db,name,slot,t)).retry,false);
 assert.equal(await claimNativeAgentRun(db,name,slot,t),null);
 entries.get(name+":"+slot).status="failed";
 assert.deepEqual(await claimNativeAgentRun(db,name,slot,t),{slot:slot+"-retry1",retry:true});
 assert.equal(await claimNativeAgentRun(db,name,slot,t),null);
});

test("native operations dashboard uses real approval and delivery evidence without declaring full autonomy",async()=>{
 const read=async path=>readFile(new URL(path,import.meta.url),"utf8");
 const endpoint=await read("../../../functions/api/crm/native-agents.ts");
 const view=await read("../../../crm/agents/native-agent-operations.mjs");
 assert.match(endpoint,/approved_campaign_policies:Number/);
 assert.match(endpoint,/confirmed_outreach_sends_last_7_days:Number/);
 assert.match(endpoint,/campaign_policy_autopilot_verified:false/);
 assert.match(view,/active approved campaign policies/);
 assert.match(view,/not proof of full agent autonomy/);
});

test("abandoned running cycles get one recovery attempt after 30 minutes",async()=>{
 const rows=new Map();
 const db={prepare(sql){let args=[];return {
  bind(...values){args=values;return this;},
  async first(){return rows.get(args[0]+":"+args[1])||null;},
  async run(){const key=args[1]+":"+args[2];
   if(rows.has(key))return {meta:{changes:0}};
   rows.set(key,{status:"running",started_at:args[3]});
   return {meta:{changes:1}};
  }
 };}};
 const first=new Date("2026-11-02T01:00:00Z"),old="2026-11-02-12",name="website_search";
 await claimNativeAgentRun(db,name,old,first);
 assert.equal(await claimNativeAgentRun(db,name,old,new Date("2026-11-02T01:15:00Z")),null);
 const recovered=await claimNativeAgentRun(db,name,old,new Date("2026-11-02T01:30:00Z"));
 assert.equal(recovered?.slot,old+"-retry1");
 assert.equal(await claimNativeAgentRun(db,name,old,new Date("2026-11-02T01:45:00Z")),null);
});
