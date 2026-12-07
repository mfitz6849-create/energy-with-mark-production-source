import {readPrivateResearch,privateDataTest} from "./private-research-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const snapshot=JSON.parse(readPrivateResearch("functions/national-research-snapshot.json")||"null");
privateDataTest(test,"Run108 source counts retain provenance without claiming unique legal entities",()=>{
 assert.equal(snapshot.run,108);
 assert.equal(snapshot.date,"2026-10-30");
 assert.equal(snapshot.counts.retained_source_rows,1929);
 assert.equal(snapshot.counts.source_url_evidence_pairs,3105);
 assert.equal(snapshot.counts.curated_first_party_email_research_rows,239);
 assert.equal(snapshot.counts.contact_holds,239);
 assert.equal(snapshot.counts.send_cleared,0);
 assert.equal(snapshot.counts.verified_distinct_legal_organisations,null);
 assert.ok(snapshot.provenance.includes("not a live"));
});
privateDataTest(test,"national Library source files are a snapshot and never become an email sending list",()=>{
 const source=JSON.stringify(snapshot);
 assert.match(source,/EWM_National_Unified_Prospect_Master_Run108_2026-10-30\.csv/);
 assert.match(source,/EWM_Cumulative_Source_Evidence_Run108_2026-10-30\.csv/);
 assert.doesNotMatch(source,/info@|hello@|contact@|(?:\+61|04)\d{7}/i);
 assert.match(snapshot.source_policy,/Do not transfer addresses, recipient identity, consent/);
});
test("private endpoint requires owner session and signals not-live-synchronised",()=>{
 const api=read("../../functions/api/crm/research-pulse.ts");
 assert.match(api,/requireOwner/);
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/cache-control":"private, no-store/);
 assert.match(api,/dated_ChatGPT_Library_metadata_snapshot_not_live_sync/);
 assert.match(api,/contact_ready_verified:false/);
 assert.match(api,/worker_research_sync_verified:false/);
 assert.doesNotMatch(api,/onRequestPost|onRequestPut|onRequestDelete/);
});
test("every existing owner workspace uses the same protected research and Knowledge Hub bridge",()=>{
 const pages=[
 ["../../crm/acquisition/advanced/index.html","acquisition"],
 ["../../crm/library/index.html","knowledge"],
 ["../../crm/social/index.html","marketing"],
 ["../../crm/agents/index.html","agents"]
 ];
 for(const [path,kind] of pages){
  const html=read(path);
  if(kind==="knowledge"){
   assert.match(html,/data-ewm-knowledge-finder/);
   assert.match(html,/\/crm\/shared\/knowledge-finder\.mjs/);
   assert.match(html,/data-include-history="true"/);
  }else{
   assert.match(html,new RegExp('data-research-pulse="'+kind+'"'));
   assert.match(html,/\/crm\/shared\/research-pulse\.mjs/);
   assert.match(html,/\/crm\/shared\/research-pulse\.css/);
  }
 }
});
test("Knowledge Hub deep link searches historical questions instead of publishing them",()=>{
 const src=read("../../crm/library/library.js");
 assert.match(src,/linkedQuery=new URLSearchParams\(location\.search\)\.get\("q"\)/);
 assert.match(src,/historical items: 900|Total historical items: 900/);
 const api=read("../../functions/api/crm/v5-knowledge.ts");
 assert.match(api,/public_articles_authorized:0/);
});
test("the shared browser bridge is read-only and source or consent boundaries are explicit",()=>{
 const js=read("../../crm/shared/research-pulse.mjs");
 assert.match(js,/\/api\/crm\/research-pulse/);
 assert.match(js,/credentials:"same-origin"/);
 assert.match(js,/Marketing & Creative|Social Media & Creative/);
 assert.match(js,/Website & AI Search Visibility/);
 assert.match(js,/No prospect contact record/);
 assert.match(js,/not yet automatically synchronised/);
 assert.doesNotMatch(js,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
});
test("current original campaign and social approval forms remain present",()=>{
 const acquisition=read("../../crm/acquisition/advanced/index.html");
 const marketing=read("../../crm/social/index.html");
 const library=read("../../crm/library/index.html");
 for(const id of ["prospect-form","campaign-form","national-master","national-evidence","research-csv-file"])
  assert.ok(acquisition.includes('id="'+id+'"'),id);
 for(const id of ["brief-form","variant-form"])assert.ok(marketing.includes('id="'+id+'"'),id);
 assert.ok(library.includes('data-knowledge-q'));
 assert.ok(library.includes('data-knowledge-history'));
 assert.ok(library.includes('id="library-research-q"'));
 assert.ok(library.includes('/api/crm/research-archive?download=recovery'));
});
