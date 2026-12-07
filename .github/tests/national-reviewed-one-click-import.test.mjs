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
 assert.match(api,/WHERE idempotency_key IN \(/);
 assert.match(api,/originalIds\.slice\(i,i\+90\)/);
 assert.match(api,/\.bind\(\.\.\.keys\)/);
 assert.match(api,/new Set\(originalIds\)\.size!==staged\.rows\.length/);
 assert.match(api,/norm\(item\.organization_name\)!==norm\(row\.organization_name\)/);
 assert.match(api,/const basis=String\(item\.contact_basis\|\|"none"\)/);
 assert.match(api,/if\(Number\(item\.contact_suppressed\)===1\)\{suppressed\+\+;continue;\}/);
 assert.match(api,/if\(basis==="verified_business_relevance"\)\{owner_reviewed_basis_recorded\+\+;continue;\}/);
 assert.match(api,/if\(basis!=="none"\)\{other_basis_recorded\+\+;continue;\}/);
 assert.match(api,/all_staged_records_present/);
 assert.match(api,/do not prove legal send clearance/);
 assert.doesNotMatch(api,/onRequestPost|onRequestPut|onRequestDelete/);
});
test("owner-authorised research-only reconciliation uses guarded readback and can safely pause",()=>{
 const html=read("../../crm/acquisition/advanced/index.html");
 const code=read("../../crm/acquisition/national-staged-import.mjs");
 assert.match(html,/id="national-staged-import"/);
 assert.match(html,/id="national-staged-start"/);
 assert.match(html,/id="national-staged-stop"/);
 assert.match(code,/if\(wrap\)void refresh\(\)\.then\(baseline=>/);
 assert.match(code,/if\(mayAutoTry\(\)\)/);
 assert.match(code,/void begin\(\{automatic:true,baseline\}\)/);
 assert.match(code,/inProgress=true;stopRequested=false;start\.disabled=true;stop\.disabled=false;\s+remember\("running"\)/);
 assert.match(code,/if\(stopRequested\)\{say\("Research sync paused before any batch/);
 assert.match(code,/\["running","attempted","paused","failed"\]\.includes\(sessionStorage\.getItem\(AUTOKEY\)\)/);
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


test("Manual and automatic import cannot overlap during source readback, and pause stops before writes",async()=>{
 const {runInNewContext}=await import("node:vm");
 const code=read("../../crm/acquisition/national-staged-import.mjs");
 const nodes=new Map(),store=new Map();
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,{disabled:false,textContent:"",listeners:{},addEventListener(k,f){this.listeners[k]=f;}});return nodes.get(id);},dispatchEvent(){}};
 const sessionStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const pending=[],requests=[];
 const reply=data=>({ok:true,redirected:false,status:200,headers:{get:()=> "application/json"},json:async()=>data});
 const fetch=async(path,init={})=>{requests.push({path,method:init.method||"GET"});return new Promise(resolve=>pending.push(resolve));};
 const baseline={ok:true,staged_run:108,staged_total:619,exact_id_and_name_verified:618,remaining:1,all_staged_records_present:false};
 runInNewContext(code,{document,sessionStorage,fetch,CustomEvent:class {},console});
 assert.equal(requests.length,1);
 const start=nodes.get("national-staged-start"),stop=nodes.get("national-staged-stop");
 start.listeners.click();start.listeners.click();
 assert.equal(requests.length,2);
 assert.equal(start.disabled,true);
 stop.listeners.click();
 pending[0](reply(baseline));pending[1](reply(baseline));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests.length,2);
 assert.ok(requests.every(r=>r.method==="GET"));
 assert.equal(start.disabled,false);assert.equal(stop.disabled,true);
 assert.equal([...store.values()][0],"paused");
 assert.match(nodes.get("national-staged-status").textContent,/paused before any batch/);
});
