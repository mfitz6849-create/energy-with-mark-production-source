import test from "node:test";
import assert from "node:assert/strict";
import {PRODUCTION_RELEASE_SQL} from "../../functions/production-reviewed-migrations.mjs";
import {ALL_NAMES,splitApprovedSql,inspectOrderedHistory,verifiedSqlPlan,
 RELEASE_CONFIRMATION} from "../../functions/production-migration-engine.mjs";
import {readFile} from "node:fs/promises";

const counts=[12,3,2,4,2,5,9,19,8,2,2,2,2];
test("the 29 release-approved names and exact 13 pending sources remain separate from later migrations",async()=>{
 assert.equal(ALL_NAMES.length,37);
 assert.deepEqual(ALL_NAMES.slice(29),[
  "0030_campaign_approval_queue_indexes.sql","0031_campaign_approval_limits.sql",
  "0032_owner_business_research_intake.sql","0033_mailbox_triage_owner_mail.sql",
  "0034_customer_proposal_presentation.sql","0035_acquisition_engagement_tracking.sql",
  "0036_social_native_schedule_receipts.sql","0037_d1_daily_row_read_hotpath_indexes.sql"
 ]);
 assert.equal(PRODUCTION_RELEASE_SQL.length,13);
 for(let i=0;i<13;i++){
  const x=await verifiedSqlPlan(16+i);
  assert.equal(x.name,ALL_NAMES[16+i]);
  assert.equal(x.statements.length,counts[i]);
  assert.ok(x.statements.every(s=>s.length>0&&!s.includes("DROP DATABASE")));
 }
});
test("trigger body semicolons are preserved within one prepared statement",()=>{
 for(const index of [5,7,8]){
  const stmts=splitApprovedSql(PRODUCTION_RELEASE_SQL[index].sql);
  const triggers=stmts.filter(x=>/^CREATE TRIGGER/i.test(x));
  assert.ok(triggers.length>=2);
  for(const trigger of triggers){
   assert.match(trigger,/\bBEGIN\b/i);
   assert.match(trigger,/\bEND\s*$/i);
   assert.match(trigger,/;/,"Trigger body requires retained semicolon");
  }
 }
});
test("bad or partial migration history never proceeds",()=>{
 assert.equal(inspectOrderedHistory(ALL_NAMES.slice(0,15)).ready,false);
 assert.equal(inspectOrderedHistory([...ALL_NAMES.slice(0,16),"0017_wrong.sql"]).ready,false);
 assert.deepEqual(inspectOrderedHistory(ALL_NAMES.slice(0,16)),{
  ready:true,applied:16,next:"0017_acquisition_pipeline.sql",completed:false,additional_migrations:[]
 });
 assert.deepEqual(inspectOrderedHistory(ALL_NAMES),{
  ready:true,applied:37,next:null,completed:true,additional_migrations:ALL_NAMES.slice(29)
 });
 assert.equal(inspectOrderedHistory([...ALL_NAMES.slice(0,35),ALL_NAMES[36]]).ready,false);
 assert.equal(inspectOrderedHistory([...ALL_NAMES,"0038_unreviewed.sql"]).ready,false);
});
test("reject invalid migration indices and dynamic SQL",async()=>{
 for(const n of [15,29,31,36,37,-1,16.5])await assert.rejects(()=>verifiedSqlPlan(n),/Migration index refused/);
 assert.throws(()=>splitApprovedSql("CREATE TABLE x (id INT)"),/Unterminated approved SQL/);
 assert.notEqual(RELEASE_CONFIRMATION.length,0);
});
test("release route demands owner Access, same-origin and exact transaction ledger",async()=>{
 const src=await readFile(new URL("../../functions/api/crm/production-migrations.ts",import.meta.url),"utf8");
 assert.match(src,/requireOwner\(request,env\)/);
 assert.match(src,/hostname\.toLowerCase\(\)!==host/);
 assert.match(src,/request\.headers\.get\("origin"\)!=="https:\/\/energywithmark\.com\.au"/);
 assert.match(src,/body\?\.confirmation!==RELEASE_CONFIRMATION/);
 assert.match(src,/verifiedSqlPlan\(gate\.state\.applied\)/);
 assert.match(src,/await env\.DB\.batch\(queries\)/);
 assert.match(src,/INSERT INTO d1_migrations \(name\) VALUES \(\?\)/);
 assert.match(src,/d1_recovery_bookmark_not_observed/);
 assert.doesNotMatch(src,/fetch\(["']https:\/\/api\.cloudflare\.com/);
 assert.doesNotMatch(src,/time-travel restore|wrangler deploy/i);
});

