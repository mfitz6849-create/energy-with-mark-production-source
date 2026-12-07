import {readFile} from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import {melbourneWebsiteCadence,inspectLandingPage,conversionPulse,decideWebsiteFocus,WEBSITE_ROUTES} from "../../../functions/native-website-growth-policy.mjs";
import {runWebsiteGrowth} from "../src/website-growth.js";
const guideLinks=path=>path==="/learn/"?'<a href="/learn/mechanical-workshop-energy/">Workshop guide</a>':path==="/learn/business-energy/"?'<a href="/learn/bakery-energy/">Bakery guide</a><a href="/learn/mechanical-workshop-energy/">Workshop guide</a>':"";
const page=path=>'<html><head><title>Helpful Solar Energy Advice</title><meta name="description" content="Useful information about your energy bill, solar and batteries for Australian business customers."><link rel="canonical" href="https://energywithmark.com.au'+path+'"></head><body><h1>Energy questions answered</h1><a href="/free-assessment/">Ask Mark</a>'+guideLinks(path)+'</body></html>';
test("active monitoring hourly, twice weekday conversion, daily audit, Monday strategic review",()=>{
 const hour7=melbourneWebsiteCadence(new Date("2026-11-01T20:10:00Z"));
 const hour8=melbourneWebsiteCadence(new Date("2026-11-01T21:10:00Z"));
 const hour9=melbourneWebsiteCadence(new Date("2026-11-01T22:10:00Z"));
 const hour10=melbourneWebsiteCadence(new Date("2026-11-01T23:10:00Z"));
 assert.ok(hour7.daily_audit);
 assert.ok(hour8.daily_improvement);
 assert.ok(hour9.check_funnel);
 assert.ok(hour10.weekly_strategy);
 assert.ok(hour10.monthly_review);
 assert.equal(melbourneWebsiteCadence(new Date("2026-11-01T12:30:00Z")).monitor,false);
 assert.equal(WEBSITE_ROUTES.length,9);
});
test("live page checker verifies content and conversion link without fabricating sessions",()=>{
 assert.deepEqual(inspectLandingPage("/learn/bakery-energy/",page("/learn/bakery-energy/"),200),[]);
 assert.ok(inspectLandingPage("/learn/bakery-energy/",page("/wrong/"),200).includes("canonical_mismatch"));
 assert.ok(inspectLandingPage("/",page("/"),503).includes("http_status"));
 const pulse=conversionPulse({starts:12,completes:5,assessmentSelections:2,publicEnquiries:1});
 assert.equal(pulse.check_completion_percent,42);
 assert.equal(pulse.verified_sessions,null);
 assert.equal(pulse.verified_search_clicks,null);
 assert.equal(decideWebsiteFocus({pulse}).kind,"funnel_research");
});
test("live discovery checks flag a missing workshop guide link and prioritise its repair",()=>{
 const path="/learn/business-energy/";
 assert.deepEqual(inspectLandingPage(path,page(path),200),[]);
 const missing=inspectLandingPage(path,page(path).replace('<a href="/learn/mechanical-workshop-energy/">Workshop guide</a>',""),200);
 assert.ok(missing.includes("missing_guide_link:/learn/mechanical-workshop-energy/"));
 const focus=decideWebsiteFocus({issues:[{path,issue:"missing_guide_link:/learn/mechanical-workshop-energy/"}]});
 assert.equal(focus.priority,1);
 assert.match(focus.title,/guide discovery/i);
});
test("native website checks record results without sending or publishing",async()=>{
 const sql=[];
 const db={prepare(q){sql.push(q);return{bind(){return this;},run:async()=>({meta:{changes:1}}),first:async()=>({n:0}),all:async()=>({results:[]})};}};
 const fetcher=async url=>({ok:true,status:200,headers:{get:()=> "text/html"},text:async()=>page(new URL(url).pathname)});
 const output=await runWebsiteGrowth({DB:db},new Date("2026-11-01T20:10:00Z"),fetcher);
 assert.equal(output.status,"checked");
 assert.equal(output.checked_pages,9);
 assert.equal(output.issues,0);
 assert.equal(output.public_pages_changed,0);
 assert.equal(output.marketing_sent,0);
 assert.ok(sql.some(x=>x.includes("ewm_website_checks")));
 assert.ok(!sql.some(x=>x.includes("lark_mail_send_attempts")));
});

test("weekday improvement uses full guide checks when choosing its priority",async()=>{
 const db={prepare(){return{bind(){return this;},run:async()=>({meta:{changes:1}}),first:async()=>null,all:async()=>({results:[]})};}};
 const fetcher=async url=>{
  const path=new URL(url).pathname;
  const html=path==="/learn/business-energy/"
   ?page(path).replace('<a href="/learn/mechanical-workshop-energy/">Workshop guide</a>',"")
   :page(path);
  return {ok:true,status:200,headers:{get:()=> "text/html"},text:async()=>html};
 };
 const output=await runWebsiteGrowth({DB:db},new Date("2026-11-01T21:10:00Z"),fetcher);
 assert.equal(output.checked_pages,9);
 assert.equal(output.issues,1);
 assert.equal(output.weekly_strategy.priority,1);
 assert.equal(output.weekly_strategy.focus,"site_conversion_repair");
});
test("owner-supplied GA4 report is linked, while report access remains unverified",async()=>{
 const load=async path=>readFile(new URL(path,import.meta.url),"utf8");
 const publicTag=await load("../../../public-analytics.js");
 const dashboard=await load("../../../crm/agents/index.html");
 const endpoint=await load("../../../functions/api/crm/native-agents.ts");
 assert.match(publicTag,/G-22EYYXBP2S/);
 assert.match(dashboard,/website-ga4-report/);
 assert.match(endpoint,/p549146575/);
 assert.match(endpoint,/ga4_property_measurement_mapping_verified:false/);
 assert.match(endpoint,/ga4_authenticated_sessions_verified:false/);
});
test("new workshop guide has original verified source links and two enquiry paths",async()=>{
 const load=async path=>readFile(new URL(path,import.meta.url),"utf8");
 const page=await load("../../../learn/mechanical-workshop-energy/index.html");
 const source=await load("../../../sitemap.xml");
 const hub=await load("../../../learn/index.html");
 const business=await load("../../../learn/business-energy/index.html");
 assert.match(page,/energy.gov.au\/business\/equipment-guides\/compressed-air/);
 assert.match(page,/free-assessment\/\?request=assessment#enquire/);
 assert.match(page,/energy-check\/\?property=business/);
 assert.match(page,/rel="canonical" href="https:\/\/energywithmark.com.au\/learn\/mechanical-workshop-energy\//);
 assert.match(source,/mechanical-workshop-energy/);
 assert.match(hub,/href="\/learn\/mechanical-workshop-energy\/"/);
 assert.match(business,/href="\/learn\/mechanical-workshop-energy\/"/);
});
