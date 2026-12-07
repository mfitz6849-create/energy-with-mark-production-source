import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";
import {officialIntelligenceUrl,validateIntelligenceFinding,intelligenceSourceContains,
 intelligenceAction,parseIntelligencePackage} from "../../functions/intelligence-policy.mjs";
import {ingestIntelligencePackage} from "../../workers/energy-with-mark-follow-up/src/intelligence-intake.js";
if(!globalThis.crypto)globalThis.crypto=webcrypto;

const sample={
 title:"Australian business energy funding depends on programme eligibility",
 summary:"The Australian Government lists grants and funding sources for business energy work. Eligibility differs by programme and state. Check the current rules before discussing a benefit with a customer.",
 source_excerpt:"Eligibility requirements can differ significantly across programs and jurisdictions",
 source_url:"https://www.energy.gov.au/business/grants-and-funding",
 category:"grant",sector:"business",jurisdiction:"Australia",
 applicability:"Australian business applicants must check the specific programme's terms"
};
test("only precise government domains, no credential or query URLs, are accepted",()=>{
 assert.equal(officialIntelligenceUrl(sample.source_url),sample.source_url);
 for(const u of ["http://energy.gov.au/","https://energy.gov.au.evil.test/","https://evil.test/energy.gov.au",
   "https://user@energy.gov.au/x","https://energy.gov.au/?x=1","https://energy.gov.au:444/"]) {
  assert.equal(officialIntelligenceUrl(u),null,u);
 }
});
test("validate only short source-backed, explicit records and bounded packages",()=>{
 assert.equal(validateIntelligenceFinding(sample).ok,true);
 assert.equal(validateIntelligenceFinding({...sample,title:"vague"}).ok,false);
 assert.equal(validateIntelligenceFinding({...sample,category:"customer_send"}).ok,false);
 assert.equal(parseIntelligencePackage({schema:"ewm-business-intelligence-v1",findings:[sample]}).ok,true);
 assert.equal(parseIntelligencePackage({schema:"ewm-business-intelligence-v1",findings:Array(4).fill(sample)}).ok,false);
});
test("official quoted text is independently matched; irrelevant or injected text is rejected",()=>{
 assert.equal(intelligenceSourceContains("<h2>Eligibility requirements can differ significantly across programs and jurisdictions</h2>",sample.source_excerpt),true);
 assert.equal(intelligenceSourceContains("<h2>Grants are always open for everyone</h2>",sample.source_excerpt),false);
 const r=intelligenceAction(sample);
 assert.equal(r.agent,"sales_growth");
 assert.match(r.detail,/Do not assert an offer is open or contact anyone/);
});
function mockDB(){
 const sources=new Set(),jobs=new Set(),statements=[];
 return {statements,prepare(sql){
  statements.push(sql);
  return {bind(...args){this.args=args;return this},async run(){
   if(sql.startsWith("INSERT OR IGNORE INTO ewm_knowledge_findings")){
    const id=this.args[0];if(sources.has(id))return {meta:{changes:0}};
    sources.add(id);return {meta:{changes:1}};
   }
   if(sql.startsWith("INSERT OR IGNORE INTO ewm_native_agent_jobs")){
    jobs.add(this.args[0]);return {meta:{changes:1}};
   }
   return {meta:{changes:0}}
  }}
 }};
}
const fakeFetch=async()=>new Response("<html><body>Eligibility requirements can differ significantly across programs and jurisdictions so always review funding guidelines.</body></html>",
 {status:200,headers:{"content-type":"text/html"}});
test("source-checked packages create one private knowledge entry and two internal jobs only",async()=>{
 const db=mockDB(),input={schema:"ewm-business-intelligence-v1",findings:[sample]};
 const first=await ingestIntelligencePackage(db,input,fakeFetch);
 assert.equal(first.status,"processed");
 assert.equal(first.inserted,1);assert.equal(first.assigned,2);
 assert.equal(first.customer_emails_sent,0);assert.equal(first.public_claims_published,0);
 assert.ok(db.statements.some(x=>x.includes("ewm_knowledge_findings")));
 assert.ok(!db.statements.some(x=>/acquisition_outreach_deliveries|lark_mail_messages|INSERT INTO enquiries/.test(x)));
 const repeat=await ingestIntelligencePackage(db,input,fakeFetch);
 assert.equal(repeat.inserted,0);assert.equal(repeat.assigned,0);
});
test("no claim is promoted when the official excerpt cannot be independently confirmed",async()=>{
 const db=mockDB();
 const result=await ingestIntelligencePackage(db,{schema:"ewm-business-intelligence-v1",findings:[sample]},
  async()=>new Response("<html>Unrelated site text</html>",{headers:{"content-type":"text/html"}}));
 assert.equal(result.status,"partial");assert.equal(result.inserted,0);
 assert.equal(db.statements.length,0);
});
test("owner API enforces both auth and same-origin for writes",()=>{
 const api=readFileSync(new URL("../../functions/api/crm/intelligence.ts",import.meta.url),"utf8");
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/request\.headers\.get\("origin"\)!==url\.origin/);
 assert.match(api,/ingestIntelligencePackage/);
 assert.doesNotMatch(api,/message:send|\.\/send|social_publish|marketing_consent=1/);
});
test("manager runs intelligence intake and official watch without creating outbound messages",()=>{
 const agent=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/native-agents.js",import.meta.url),"utf8");
 const watch=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/official-intelligence-watch.js",import.meta.url),"utf8");
 assert.match(agent,/await reconcileHeldIntelligence\(db,fetcher\)/);
 assert.match(agent,/await watchOfficialIntelligenceSources\(db,now,fetcher\)/);
 assert.match(watch,/intelligence_source_change/);
 assert.doesNotMatch(watch,/\.send\(|provider\.send|INSERT INTO acquisition_outreach/);
});

test("held intelligence is validated after mail staging in the existing cron",()=>{
 const worker=readFileSync(new URL("../../workers/energy-with-mark-follow-up/src/index.js",import.meta.url),"utf8");
 const stage=worker.indexOf("const internalTransfer=await processInternalTransferMessages(env,messages,token)");
 const validate=worker.indexOf("const internalIntelligence=await reconcileHeldIntelligence(env.DB)");
 const outreach=worker.indexOf("const qualifiedHandoff=await processChatGptOutreachMessages");
 assert.ok(stage>=0&&validate>stage&&outreach>validate,"private source gate follows attachment staging, preceding independent outreach logic");
 assert.match(worker,/internal_intelligence:internalIntelligence/);
 assert.match(worker,/ewm_internal_intelligence_reconciliation/);
 assert.doesNotMatch(worker.slice(stage,validate),/sendEmail\(|provider\.send\(/);
});

test("bounded verification handles a 415 KB official page but rejects over 512 KB",async()=>{
 const input={schema:"ewm-business-intelligence-v1",findings:[sample]};
 const readable="<html><body>"+sample.source_excerpt+" "+"a".repeat(415000)+"</body></html>";
 assert.ok(new TextEncoder().encode(readable).length>400000);
 const accepted=await ingestIntelligencePackage(mockDB(),input,
  async()=>new Response(readable,{headers:{"content-type":"text/html"}}));
 assert.equal(accepted.status,"processed");
 assert.equal(accepted.inserted,1);
 const excessive="<html><body>"+sample.source_excerpt+" "+"a".repeat(513000)+"</body></html>";
 const blocked=await ingestIntelligencePackage(mockDB(),input,
  async()=>new Response(excessive,{headers:{"content-type":"text/html"}}));
 assert.equal(blocked.status,"partial");
 assert.equal(blocked.inserted,0);
 assert.equal(blocked.records[0].reason,"official_excerpt_not_confirmed");
});
