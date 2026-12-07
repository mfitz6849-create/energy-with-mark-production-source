import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {onRequest} from "../../functions/api/_middleware.js";
test("new D1 modules fail closed on Production before migration 0026",async()=>{
 const source=await readFile(new URL("../../functions/api/_middleware.js",import.meta.url),"utf8");
 assert.ok(source.includes('url.hostname.toLowerCase()==="energywithmark.com.au"'));
 for(const name of ["acquisition","social-workspace","customer-relationships","owner-availability","content-calendar","today-summary"])assert.ok(source.includes(name));
 assert.match(source,/EXISTS\(SELECT 1 FROM d1_migrations WHERE name=/);
 assert.match(source,/tables_present/);
 assert.match(source,/0026_owner_unavailability_blocks\.sql/);
 assert.match(source,/production_schema_upgrade_pending/);
 assert.match(source,/status:503/);
 assert.match(source,/return next\(\)/);
});
test("existing public intake and read-only production diagnostics remain outside new-module gate",async()=>{
 const src=await readFile(new URL("../../functions/api/_middleware.js",import.meta.url),"utf8");
 assert.ok(src.includes('newSchemaRoute'));
 const a=src.indexOf("const newSchemaRoute=");
 const end=src.indexOf(".test(url.pathname)",a);
 const gate=src.slice(a,end);
 for(const name of ["/api/enquiries","/api/bill-documents","/api/crm/enquiries","/api/crm/production-migrations","/api/crm/production-release-preflight"]){
  assert.equal(gate.includes(name),false,"Do not block essential existing customer path "+name);
 }
 assert.match(src,/if \(!isProjectPreviewHost\(url\.hostname\)\)/);
 assert.match(src,/readPreviewReadiness\(env\)/);
});


test("Production gate requires both migration marker and all ten tables and performs no writes",async()=>{
 for(const [row,expected] of [[{applied:1,tables_present:10},200],[{applied:0,tables_present:10},503],[{applied:1,tables_present:9},503],[null,503]]){
  let calls=0,nextCalls=0;
  const result=await onRequest({request:new Request("https://energywithmark.com.au/api/crm/today-summary"),env:{DB:{prepare(sql){calls++;assert.match(sql,/^SELECT /);assert.match(sql,/0026_owner_unavailability_blocks\.sql/);return {first:async()=>row}}}},next:async()=>{nextCalls++;return new Response("ok")}});
  assert.equal(result.status,expected);
  assert.equal(calls,1);
  assert.equal(nextCalls,expected===200?1:0);
 }
 const failed=await onRequest({request:new Request("https://energywithmark.com.au/api/crm/today-summary"),env:{DB:{prepare(){throw Error("offline")}}},next:()=>{throw Error("must fail closed")}});
 assert.equal(failed.status,503);
 assert.equal((await failed.json()).error,"production_schema_unavailable");
});
