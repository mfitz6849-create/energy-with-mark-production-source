import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {RELEASE_EVIDENCE_TABLES,readOnlyReleaseCounts,buildReleaseEvidenceStatus} from "../../functions/release-evidence-observer.mjs";
function mockDb({missing=[],bad=[],badGroups=[]}={}){
 const statements=[];
 const db={
  prepare(sql){
   statements.push(sql);
   assert.match(sql,/^SELECT /,"A release observation must be read-only");
   assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|REPLACE|PRAGMA)\b/i);
   assert.doesNotMatch(sql,/SELECT\s+\*/i);
   if(sql.includes("sqlite_master")){
    return {async all(){return {results:RELEASE_EVIDENCE_TABLES.filter(n=>!missing.includes(n)).map(name=>({name}))};}};
   }
   const table=sql.match(/^SELECT (?:COUNT\(\*\) AS n|status,COUNT\(\*\) AS n) FROM ([a-z_]+)(?: GROUP BY status)?$/)?.[1];
   assert.ok(table&&RELEASE_EVIDENCE_TABLES.includes(table),"No dynamic SQL table source permitted");
   if(bad.includes(table)||(badGroups.includes(table)&&sql.includes("GROUP BY status")))throw Error("fictional query failed");
   return {
    async first(){return {n:table==="assessment_reports"?3:1};},
    async all(){return {results:table==="assessment_reports"
      ?[{status:"owner_review",n:2},{status:"rejected",n:1}]
      :[{status:"sent_confirmed",n:1}]};},
   };
  },
 };
 return {db,statements};
}
test("authenticated release count observer issues constant aggregate SELECT queries, no PII rows or writes",async()=>{
 const x=mockDb(),snapshot=await readOnlyReleaseCounts(x.db);
 assert.equal(snapshot.complete,true);
 assert.deepEqual(Object.keys(snapshot.tables),[...RELEASE_EVIDENCE_TABLES]);
 assert.deepEqual(snapshot.tables.assessment_reports,{status:"observed",count:3});
 assert.deepEqual(snapshot.statuses.assessment_reports,{owner_review:2,rejected:1});
 assert.equal(snapshot.status_aggregates.assessment_reports,"observed");
 assert.equal(x.statements.length,1+RELEASE_EVIDENCE_TABLES.length+3);
 for(const k of Object.keys(snapshot.tables))assert.deepEqual(Object.keys(snapshot.tables[k]).sort(),["count","status"]);
 assert.equal(JSON.stringify(snapshot).includes("fictional@example.invalid"),false);
});
test("missing table or failed aggregate never fabricates a green observation",async()=>{
 const x=mockDb({missing:["proposal_documents"],bad:["lark_mail_messages"]});
 const result=await readOnlyReleaseCounts(x.db);
 assert.equal(result.complete,false);
 assert.deepEqual(result.tables.proposal_documents,{status:"missing",count:null});
 assert.deepEqual(result.tables.lark_mail_messages,{status:"unavailable",count:null});
});
test("both on-demand delivery tables absent is reported as not initialized, not as a query failure",async()=>{
 const x=mockDb({missing:["assessment_delivery_queue","assessment_delivery_receipts"]});
 const result=await readOnlyReleaseCounts(x.db);
 assert.equal(result.complete,true);
 for(const table of ["assessment_delivery_queue","assessment_delivery_receipts"]){
   assert.deepEqual(result.tables[table],{status:"not_initialized",count:null});
   assert.equal(result.statuses[table],null);
   assert.equal(result.status_aggregates[table],"not_initialized");
 }
 assert.equal(result.tables.assessment_reports.status,"observed");
 assert.equal(x.statements.length,1+RELEASE_EVIDENCE_TABLES.length-2+1);
 assert.equal(x.statements.some(sql=>sql.includes("CREATE TABLE")),false);
});
test("a partially initialized delivery table pair remains a genuine schema warning",async()=>{
 for(const missing of ["assessment_delivery_queue","assessment_delivery_receipts"]){
   const x=mockDb({missing:[missing]});
   const result=await readOnlyReleaseCounts(x.db);
   assert.equal(result.complete,false);
   assert.deepEqual(result.tables[missing],{status:"missing",count:null});
   assert.equal(result.statuses[missing],null);
   assert.equal(result.status_aggregates[missing],"table_unavailable");
 }
});
test("a failed aggregate in an initialized on-demand table is not treated as pending",async()=>{
 const x=mockDb({bad:["assessment_delivery_queue"]});
 const result=await readOnlyReleaseCounts(x.db);
 assert.equal(result.complete,false);
 assert.deepEqual(result.tables.assessment_delivery_queue,{status:"unavailable",count:null});
});

test("a failed status breakdown is named without exposing rows or raw SQL errors",async()=>{
 const x=mockDb({badGroups:["assessment_reports"]});
 const result=await readOnlyReleaseCounts(x.db);
 assert.equal(result.complete,false);
 assert.deepEqual(result.tables.assessment_reports,{status:"observed",count:3});
 assert.equal(result.statuses.assessment_reports,null);
 assert.equal(result.status_aggregates.assessment_reports,"unavailable");
 assert.equal(JSON.stringify(result).includes("fictional query failed"),false);
});
test("Preview identity and disabled write flag are required for even a safe observational state",()=>{
 const counts={complete:true,tables:{},statuses:{}};
 const common={hostname:"abcdef.energy-with-mark-business.pages.dev",stage3cFlag:"disabled",counts,
 checkedAt:"2026-10-29T00:00:00.000Z"};
 const good=buildReleaseEvidenceStatus({...common,previewDatabaseVerified:true});
 assert.equal(good.preview_write_safe,true);
 assert.equal(good.preview_database_identity,"verified");
 assert.equal(good.acceptance.stage3c_http_201_and_409,"not_attested_by_read_only_diagnostics");
 assert.equal(good.acceptance.stage4_opensolar_provider_draft,"not_attested_by_read_only_diagnostics");
 assert.equal(good.acceptance.github_actions_same_head,"requires_external_git_hub_verification");
 for(const changed of [
  {previewDatabaseVerified:false}, {stage3cFlag:"enabled"},
  {hostname:"energy-with-mark-business.pages.dev",previewDatabaseVerified:true},
  {hostname:"energywithmark.com.au",previewDatabaseVerified:true},
 ]){
  assert.equal(buildReleaseEvidenceStatus({...common,previewDatabaseVerified:true,...changed}).preview_write_safe,false,JSON.stringify(changed));
 }
});
test("release API protects read-only aggregates with owner JWT, no arbitrary SQL, no write routes",async()=>{
 const [route,view,html,crm]=await Promise.all([
  readFile(new URL("../../functions/api/crm/release-evidence.ts",import.meta.url),"utf8"),
  readFile(new URL("../../crm/release/evidence-view.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm/release/index.html",import.meta.url),"utf8"),
  readFile(new URL("../../crm/index.html",import.meta.url),"utf8"),
 ]);
 const owner=route.indexOf("requireOwner(request,env)");
 const query=route.indexOf("readOnlyReleaseCounts(env.DB)");
 assert.ok(owner>0&&query>owner,"Owner authentication must precede any D1 observation");
 assert.match(route,/isOwnerApplicationHost\(url\.hostname\)/);
 assert.match(route,/isVerifiedPreviewDatabase\(env\)/);
 assert.match(route,/if\(url\.search\)return json/);
 assert.match(route,/counts\.complete\?200:206/);
 assert.doesNotMatch(route,/onRequestPost|onRequestPut|onRequestDelete|\.run\(|\.batch\(/);
 assert.match(view,/method:"GET"/);
 assert.doesNotMatch(view,/method:"POST"|\.innerHTML|localStorage|sessionStorage/);
 assert.match(html,/noindex,nofollow/);
 assert.match(html,/id="release-gates"/);
 assert.match(crm,/href="\/crm\/release\/"/);
});
