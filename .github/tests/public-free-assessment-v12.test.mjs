import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=async path=>readFile(new URL("../../"+path,import.meta.url),"utf8");

test("dedicated Free Assessment page owns the unchanged consent-based enquiry workflow",async()=>{
 const [home,assessment,site,css,sitemap]=await Promise.all(["index.html","free-assessment/index.html","site.js","public-assessment-v12.css","sitemap.xml"].map(read));
 assert.ok(home.includes('id="enquire" class="ewm-home-contact"'),"Old homepage anchor must remain a short CTA");
 assert.ok(!home.includes('id="enquiry-form"'),"Full form must not clutter homepage");
 assert.ok(assessment.includes('<form id="enquiry-form">'));
 assert.ok(assessment.includes('id="assessment-path-note"'));
 assert.ok(assessment.includes('id="assessment-ai-choice"'));
 assert.ok(assessment.includes('id="optional-property-details"'));
 assert.ok(assessment.includes('id="multi-site-fields"'));
 assert.ok(assessment.includes('id="add-site"'));
 for(const field of ["name","email","phone","interest","property_type","property_sector","property_name","property_address","property_suburb","property_state","postcode","message","contact_preference","consent","marketing_consent","website"])assert.ok(assessment.includes('name="'+field+'"'),"Field lost: "+field);
 assert.ok(assessment.includes('name="consent" type="checkbox" value="yes" required'));
 assert.ok(assessment.includes('name="marketing_consent" type="checkbox" value="yes"')&&!assessment.includes('name="marketing_consent" type="checkbox" value="yes" required'));
 assert.equal((assessment.match(/<form id="enquiry-form">/g)||[]).length,1);
 assert.equal((assessment.match(/<form\b/g)||[]).length,(assessment.match(/<\/form>/g)||[]).length);
 assert.ok(assessment.includes('rel="canonical" href="https://energywithmark.com.au/free-assessment/"'));
 assert.ok(assessment.includes('href="/public-assessment-v12.css?v=20261031-1"'));
 assert.ok(sitemap.includes('https://energywithmark.com.au/free-assessment/'));
 assert.ok(site.includes('location.replace("/free-assessment/" + location.search + "#enquire")'));
 assert.ok(site.includes('continuation.get("request") === "assessment"'));
 assert.ok(site.includes('continuation.get("from") === "quick" && form'));
 assert.ok(site.includes('carryQuickInputsToEnquiry()'));
 assert.ok(site.includes('fetch("/api/enquiries"'));
 assert.match(site,/billLink\.href = "\/bill-upload\/"/);
 assert.match(site,/handoffPrivateReference\(billLink, body\.reference\)/);
 assert.doesNotMatch(site,/\.href\s*=\s*["'\x60]\/(?:bill-upload|progress)\/\?reference=/);
 assert.ok(css.includes('.ewm-home-contact')&&css.includes('.ewm-assessment-enquiry'));
 assert.ok(assessment.includes('ABN 40 893 359 837'));
});

test("all conversion entry points route to the same consent form without losing quick or detailed context",async()=>{
 const pages=["index.html","about/index.html","energy-check/index.html","calculator/index.html","learn/index.html","learn/business-energy/index.html","learn/understand-your-bill/index.html"];
 for(const path of pages){
   const page=await read(path);
   assert.ok(!page.includes('href="/?request=assessment#enquire"'),"Legacy assessment link in "+path);
   assert.ok(!page.includes('href="/#enquire"'),"Legacy contact link in "+path);
   assert.ok(page.includes('href="/free-assessment/'),"No direct form route in "+path);
 }
 const check=await read("energy-check/index.html");
 assert.ok(check.includes('href="/free-assessment/?from=quick&amp;request=assessment#enquire"'));
 assert.ok(check.includes('href="/free-assessment/?from=quick#enquire"'));
 const detailed=await read("calculator/index.html");
 assert.ok(detailed.includes('href="/free-assessment/?from=detailed&amp;next=contact#enquire"'));
 const home=await read("index.html");
 for(const type of ["home","business","farm","community"])assert.ok(home.includes('data-quick-property="'+type+'">'));
});
