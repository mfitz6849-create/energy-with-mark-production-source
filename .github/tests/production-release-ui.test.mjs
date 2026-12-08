import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("owner readiness page shows read-only release status without writing or triggering migrations",async()=>{
 const html=await readFile(new URL("../../crm/setup/index.html",import.meta.url),"utf8");
 const js=await readFile(new URL("../../crm/setup/production-release.js",import.meta.url),"utf8");
 assert.match(html,/id="production-release-report"/);
 assert.match(html,/id="production-release-refresh"/);
 assert.match(html,/src="\/crm\/setup\/production-release\.js(?:\?v=[a-z0-9-]+)?"/);
 for(const value of ["history_missing","history_diverged","migrations_pending","history_observed_not_certified"]){
  assert.ok(js.includes(value));
 }
 assert.ok(js.includes('credentials:"same-origin"'));
 assert.ok(js.includes('cache:"no-store"'));
 assert.ok(js.includes('reportRisk.textContent="Record safety check needed'));
 assert.ok(js.includes("document.createElement(\"li\")"));
 assert.doesNotMatch(js,/method\s*:\s*["'](?:POST|PUT|DELETE|PATCH)["']/i);
 assert.doesNotMatch(js,/innerHTML\s*=/);
 assert.doesNotMatch(js,/section2-migrate|section2-adopt-baseline|fetch\([^)]*\/api\/crm\/.*send/);
});

test("equal migration count cannot hide a divergent history and a failed refresh hides stale panels",async()=>{
 const {runInNewContext}=await import("node:vm");
 const js=await readFile(new URL("../../crm/setup/production-release.js",import.meta.url),"utf8");
 const nodes=new Map();
 const make=()=>({hidden:false,textContent:"",children:[],get firstChild(){return this.children[0]},removeChild(){this.children.shift()},appendChild(n){this.children.push(n)},addEventListener(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)};
 const ctx={document:{querySelector:get,createElement:make},fetch:async()=>({ok:false,status:503})};
 const api=runInNewContext(js.replace("void readReleasePreflight();","")+"; ({renderReleaseResult,readReleasePreflight})",ctx);
 const payload={observation:{state:"history_diverged",history:{status:"diverged",applied_count:37,pending_names:null}},migration_safety:{state:"history_not_eligible",anomalies:["migration_history_not_at_expected_baseline"]}};
 api.renderReleaseResult(payload);
 assert.equal(get("#production-migration-safety").hidden,false);
 assert.match(get("#production-release-detail").textContent,/approved ordered names do not match/);
 api.renderReleaseResult({...payload,observation:{state:"history_observed_not_certified",history:{status:"expected_names_present",applied_count:37,pending_names:[]}}});
 assert.equal(get("#production-migration-safety").hidden,true);
 api.renderReleaseResult(payload);
 await api.readReleasePreflight();
 for(const id of ["#production-release-tables","#production-release-pending","#production-release-risk","#production-recovery-point","#production-postmigration-panel","#production-migration-safety"])assert.equal(get(id).hidden,true,id);
 assert.match(get("#production-release-state").textContent,/unavailable/);
});
test("release evidence requires exact ordered history, no pending names and postmigration checks",async()=>{
 const js=await readFile(new URL("../../crm/release/evidence-view.mjs",import.meta.url),"utf8");
 const {runInNewContext}=await import("node:vm");
 const start=js.indexOf("const schemaPassed="),end=js.indexOf(";",start);
 assert.ok(start>0&&end>start);
 const check=(observation)=>runInNewContext(js.slice(start,end+1)+"; schemaPassed",{expectedMigrationCount:37,count:37,history:observation.history,preflight:{observation,post_migration_integrity:{state:"post_migration_checks_clear_release_tests_pending"}}});
 const complete={state:"history_observed_not_certified",history:{status:"expected_names_present",pending_names:[]}};
 assert.equal(check(complete),true);
 assert.equal(check({...complete,state:"history_diverged"}),false);
 assert.equal(check({...complete,history:{status:"diverged",pending_names:null}}),false);
 assert.equal(check({...complete,history:{status:"expected_names_present",pending_names:["unresolved"]}}),false);
});
