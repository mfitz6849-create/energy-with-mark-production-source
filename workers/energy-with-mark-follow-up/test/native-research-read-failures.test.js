import test from "node:test";
import assert from "node:assert/strict";
import {research} from "../src/native-agents.js";

const INDEX_SCHEMA=[
 {type:"table",name:"acquisition_prospects",tbl_name:"acquisition_prospects",sql:"CREATE TABLE acquisition_prospects (id TEXT)"},
 {type:"table",name:"acquisition_events",tbl_name:"acquisition_events",sql:"CREATE TABLE acquisition_events (id TEXT)"},
 {type:"index",name:"acquisition_prospects_sector_summary_idx",tbl_name:"acquisition_prospects",
  sql:"CREATE INDEX acquisition_prospects_sector_summary_idx ON acquisition_prospects(sector, contact_email, contact_basis, id) WHERE contact_suppressed=0 AND status<>'disqualified'"},
 {type:"index",name:"acquisition_events_prospect_type_idx",tbl_name:"acquisition_events",
  sql:"CREATE INDEX acquisition_events_prospect_type_idx ON acquisition_events(prospect_id, event_type)"}
];

test("missing migration indexes hold native research before costly prospect scanning or writing",async()=>{
 let prospectScans=0,writes=0;
 const db={prepare(sql){
  if(sql.includes("FROM acquisition_prospects"))prospectScans++;
  return {
   all:async()=>({success:true,results:INDEX_SCHEMA.slice(0,2)}),
   first:async()=>({n:0}),
   run:async()=>{writes++;return {meta:{changes:1}};}
  };
 }};
 const result=await research(db,new Date("2026-11-03T00:00:00Z"));
 assert.equal(result.status,"index_migration_pending");
 assert.equal(result.reason,"index_migration_index_missing");
 assert.equal(result.counts_verified,false);
 assert.equal(prospectScans,0);
 assert.equal(writes,0);
 assert.equal("clubs" in result,false);
});

test("incorrect index definitions cannot silently clear D1 safety gate",async()=>{
 let reads=0;
 const db={prepare(sql){return{
  all:async()=>{reads++;return {success:true,results:INDEX_SCHEMA.map(x=>x.name==="acquisition_events_prospect_type_idx"?{...x,sql:"CREATE INDEX acquisition_events_prospect_type_idx ON acquisition_events(event_type)"}:x)};},
  run:async()=>{throw Error("unexpected mutation");}
 };}};
 const result=await research(db,new Date("2026-11-03T00:00:00Z"));
 assert.equal(result.status,"index_migration_pending");
 assert.equal(result.reason,"index_migration_existing_definition_conflict");
 assert.equal(reads,1);
});

test("a failed source read cannot be reported as zero prospects",async()=>{
 let writes=0;
 const db={prepare(sql){return{
  all:async()=>sql.includes("FROM sqlite_master")?{success:true,results:INDEX_SCHEMA}:{success:false,results:[]},
  first:async()=>({n:0}),
  run:async()=>{writes++;return {meta:{changes:1}};}
 };}};
 await assert.rejects(()=>research(db,new Date("2026-11-02T01:00:00Z")),/research_source_read_unavailable/);
 assert.equal(writes,0);
});

test("missing workshop source evidence is an error rather than an invented count",async()=>{
 let writes=0;
 const db={prepare(sql){return{
  all:async()=>sql.includes("FROM sqlite_master")?{success:true,results:INDEX_SCHEMA}:{success:true,results:[]},
  first:async()=>null,
  run:async()=>{writes++;return {meta:{changes:1}};}
 };}};
 await assert.rejects(()=>research(db,new Date("2026-11-02T01:00:00Z")),/research_workshop_count_unavailable/);
 assert.equal(writes,0);
});

test("a genuine empty research result after index verification does not claim contact readiness",async()=>{
 const db={prepare(sql){return{
  bind(){return this;},
  all:async()=>sql.includes("FROM sqlite_master")?{success:true,results:INDEX_SCHEMA}:{success:true,results:[]},
  first:async()=>({n:0}),
  run:async()=>({meta:{changes:1}})
 };}};
 const r=await research(db,new Date("2026-11-02T01:00:00Z"));
 assert.equal(r.clubs,0);
 assert.equal(r.workshops,0);
 assert.equal(r.manufacturers,0);
 assert.equal(r.selected_research_priority,null);
 assert.equal(r.ranking_basis,"evidence_and_recorded_replies_not_revenue_forecast");
});
