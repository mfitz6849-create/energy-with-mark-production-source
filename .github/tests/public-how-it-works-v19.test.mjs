import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=async p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
const publicPages=["index.html","about/index.html","energy-check/index.html","free-assessment/index.html","learn/index.html","learn/business-energy/index.html","learn/understand-your-bill/index.html"];
test("homepage keeps a single small three-step process and all existing visitor conversion routes",async()=>{
 const home=await read("index.html");
 assert.equal((home.match(/id="quick-check" class="ewm-quick-teaser ewm-process-compact"/g)||[]).length,1);
 assert.ok(home.includes('id="how" class="ewm-section-anchor"'));
 assert.ok(home.includes('id="what-you-get" class="ewm-section-anchor"'));
 assert.ok(home.includes('id="questions" class="ewm-section-anchor"'));
 assert.ok(home.includes('id="common-questions"'));
 assert.ok(home.includes('id="about"'));
 assert.ok(home.includes('id="enquire"'));
 assert.ok(!home.includes('class="ewm-report-preview"'));
 assert.ok(!home.includes('class="ewm-v3-value-copy"'));
 for(const step of ["Tell me about your property","Let's look at your energy use","Understand your choices"])assert.ok(home.includes(step));
 assert.ok(home.includes('href="/how-it-works/"'));
 assert.ok(home.includes('href="/energy-check/"'));
 assert.ok(home.includes('href="/free-assessment/?request=assessment#enquire"'));
 assert.ok(home.includes('href="/free-assessment/#enquire"'));
 for(const type of ["home","business","farm","community"])assert.ok(home.includes('data-quick-property="'+type+'">'));
 assert.match(home,/that partner pays Energy With Mark a commission after your final payment/);
 assert.match(home,/qualified installer is responsible for the final design and installation/);
 assert.ok(!home.includes('id="enquiry-form"'));
});
test("dedicated How It Works page explains the full process without new lead or personal data forms",async()=>{
 const page=await read("how-it-works/index.html");
 assert.ok(page.includes('<link rel="canonical" href="https://energywithmark.com.au/how-it-works/">'));
 assert.ok(page.includes('<meta property="og:url" content="https://energywithmark.com.au/how-it-works/">'));
 assert.ok(page.includes('aria-current="page">Our Process</a>'));
 assert.ok(page.includes('src="/assets/brand/mark-front.webp"'));
 for(const label of ["THREE EASY STEPS","WHAT AN ENERGY REVIEW COVERS","DIFFERENT PROPERTIES, DIFFERENT NEEDS","IF YOU WANT TO GO AHEAD","How is your advice free?","Common questions"])assert.ok(page.includes(label),label);
 assert.ok(page.includes("partner pays Energy With Mark a commission after your final payment"));
 assert.ok(page.includes("qualified installer is responsible for the final design and installation"));
 assert.ok(page.includes("not savings, real progress, performance or prices"));
 assert.ok(page.includes('href="/energy-check/"'));
 assert.ok(page.includes('href="/free-assessment/?request=assessment#enquire"'));
 assert.ok(page.includes('href="/free-assessment/#enquire"'));
 assert.ok(page.includes('href="/privacy/"'));
 assert.ok(page.includes('ABN 40 893 359 837'));
 assert.equal((page.match(/<form\b/g)||[]).length,0);
 assert.ok(!page.includes('id="enquiry-form"')&&!page.includes("fetch('/api/"));
 assert.equal((page.match(/<section\b/g)||[]).length,(page.match(/<\/section>/g)||[]).length);
});
test("all existing public process navigation goes directly to the new page",async()=>{
 for(const path of publicPages){
  const page=await read(path);
  assert.ok(page.includes('href="/how-it-works/"'),path);
  assert.ok(!page.includes('href="/#how"')&&!page.includes('href="#how"'),path);
 }
 const sitemap=await read("sitemap.xml");
 assert.equal((sitemap.match(/<loc>https:\/\/energywithmark.com.au\/how-it-works\/<\/loc>/g)||[]).length,1);
});
test("new page and shortened homepage are responsive and preserve essential visual links",async()=>{
 const css=await read("public-how-it-works-v19.css");
 assert.ok(css.includes(".ewm-process-compact-steps"));
 assert.ok(css.includes(".ewm-process-review-grid"));
 assert.ok(css.includes("@media(max-width:800px)"));
 assert.ok(css.includes("@media(max-width:600px)"));
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
 const free=await read("free-assessment/index.html");
 assert.ok(free.includes('<form id="enquiry-form">'));
 assert.ok(free.includes('name="consent" type="checkbox" value="yes" required'));
});
