import {readPrivateResearch,privateDataTest} from "./private-research-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const staged=JSON.parse(readPrivateResearch("functions/data/national-run108-reviewed.json")||"null");
privateDataTest(test,"private Run108 staging preserves 619 source-checked research records and nothing contact-ready",()=>{
 assert.equal(staged.schema,"ewm-national-research-staged-v1");
 assert.equal(staged.run,108);
 assert.equal(staged.rows.length,619);
 const ids=new Set();
 for(const row of staged.rows){
  const m=/^Research ID (NAT-\d{5}|VIC-MFG-\d{3}) — /.exec(row.verified_facts);
  assert.ok(m, "source ID required");
  assert.ok(!ids.has(m[1]),"duplicate source ID");
  ids.add(m[1]);
  assert.equal(row.contact_basis,"none");
  assert.equal(row.sector,"business");
  assert.equal(row.source_type,"public_business_source");
  assert.match(row.source_url,/^https:\/\//);
  assert.ok(row.organization_name.length>=2);
  assert.ok(!Object.values(row).some(v=>typeof v==="string"&&v.includes("@")),"contact information leaked");
  for(const key of ["contact_name","contact_email","contact_role","contact_evidence","contact_address_source_url","contact_expectation_evidence","contact_basis_checked_at"])
   assert.equal(row[key],undefined,"no contact field may be bundled");
 }
 assert.equal([...ids].filter(x=>x.startsWith("NAT-")).length,545);
 assert.equal([...ids].filter(x=>x.startsWith("VIC-MFG-")).length,74);
});
test("staged import uses exact owner-protected existing 25-row research batch route, never drafts or campaigns",()=>{
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 assert.match(api,/const reviewedRun108=await loadProtectedArchive\(env\.EWM_MEDIA,RUN108\)/);
 assert.match(api,/import_prepared_national_run108_batch/);
 assert.match(api,/!Number\.isInteger\(offset\)/);
 assert.match(api,/offset%25!==0/);
 assert.match(api,/reviewedRun108\.rows\.slice\(offset,offset\+25\)/);
 assert.match(api,/today-source>90\*86400000/);
 assert.match(api,/timeZone:"Australia\/Melbourne"/);
 assert.match(api,/Date\.UTC\(Number\(local\.year\)/);
 assert.match(api,/row\.contact_basis!=="none"/);
 assert.match(api,/Object\.values\(row\)\.some\(v=>typeof v==="string"&&v\.includes\("@"\)\)/);
 assert.match(api,/input=\{action:"import_research_batch",rows:batch\}/);
 assert.match(api,/const owner=await authorized\(request,env\)/);
 assert.match(api,/request\.headers\.get\("origin"\)!==new URL\(request\.url\)\.origin/);
 assert.match(api,/imported_status:"research_only"/);
 assert.match(api,/contacts_emailed:0,campaigns_activated:0/);
});
test("readback certifies source identity and explicitly refuses missing contact permissions",()=>{
 const api=read("../../functions/api/crm/national-research-sync.ts");
 assert.match(api,/requireOwner/);
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/cache-control":"private, no-store/);
 assert.match(api,/WHERE idempotency_key LIKE 'national:%'/);
 assert.match(api,/norm\(item\.organization_name\)!==norm\(row\.organization_name\)/);
 assert.match(api,/item\.contact_basis!=="none"/);
 assert.match(api,/all_staged_records_present/);
 assert.match(api,/not legal verification/);
 assert.doesNotMatch(api,/onRequestPost|onRequestPut|onRequestDelete/);
});
test("owner-controlled one-click interface does not import on page load and can safely stop",()=>{
 const html=read("../../crm/acquisition/advanced/index.html");
 const code=read("../../crm/acquisition/national-staged-import.mjs");
 assert.match(html,/id="national-staged-import"/);
 assert.match(html,/id="national-staged-start"/);
 assert.match(html,/id="national-staged-stop"/);
 assert.match(code,/window\.confirm\(/);
 assert.match(code,/start\?\.addEventListener\("click",\(\)=>void begin\(\)\)/);
 assert.match(code,/stopRequested/);
 assert.match(code,/action:"import_prepared_national_run108_batch"/);
 assert.match(code,/result\.contacts_emailed!==0\|\|result\.campaigns_activated!==0/);
 assert.match(code,/await refresh\(\)/);
 assert.doesNotMatch(code,/setInterval|setTimeout|window\.location\.reload/);
});
test("repaired acquisition event handler registers only one listener per page, not per event",()=>{
 const code=read("../../crm/acquisition/owner-growth-guide.mjs");
 assert.match(code,/function showImportTarget\(\)/);
 assert.match(code,/window\.addEventListener\("hashchange",showImportTarget\)/);
 assert.match(code,/document\.addEventListener\("ewm:acquisition-loaded",\(\)=>\{showImportTarget\(\);if\(panel\)void load\(\);\}\)/);
 assert.doesNotMatch(code,/document\.addEventListener\("ewm:acquisition-loaded",\(\)=>\{function showImportTarget/);
});
