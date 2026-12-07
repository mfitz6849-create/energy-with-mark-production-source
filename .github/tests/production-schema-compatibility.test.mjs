import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("new D1 modules fail closed on Production before migration 0026",async()=>{
 const source=await readFile(new URL("../../functions/api/_middleware.js",import.meta.url),"utf8");
 assert.ok(source.includes('url.hostname.toLowerCase()==="energywithmark.com.au"'));
 for(const name of ["acquisition","social-workspace","customer-relationships","owner-availability","content-calendar","today-summary"])assert.ok(source.includes(name));
 assert.match(source,/SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1/);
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
