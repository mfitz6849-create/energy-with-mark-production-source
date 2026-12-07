import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=path=>readFile(new URL("../../"+path,import.meta.url),"utf8");
test("bakery cornerstone is sourced, canonical, accessible and funnels through existing CRM",async()=>{
 const [p,css,biz,hub,sitemap,robots]=await Promise.all([
  read("learn/bakery-energy/index.html"),read("public-bakery-energy-v20.css"),
  read("learn/business-energy/index.html"),read("learn/index.html"),
  read("sitemap.xml"),read("robots.txt")]);
 assert.match(p,/<html lang="en-AU">/);
 assert.match(p,/<meta name="viewport"/);
 assert.match(p,/rel="canonical" href="https:\/\/energywithmark.com.au\/learn\/bakery-energy\/"/);
 assert.match(p,/name="robots" content="index,follow"/);
 assert.equal((p.match(/<h1\b/g)||[]).length,1);
 assert.equal((p.match(/<form\b/g)||[]).length,0);
 assert.equal((p.match(/<details\b/g)||[]).length,6);
 assert.equal((p.match(/<\/details>/g)||[]).length,6);
 assert.equal((p.match(/<section\b/g)||[]).length,(p.match(/<\/section>/g)||[]).length);
 assert.equal((p.match(/<article\b/g)||[]).length,(p.match(/<\/article>/g)||[]).length);
 const ids=[...p.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const link of ["/energy-check/?property=business#quick-check","/free-assessment/?request=assessment#enquire","/learn/understand-your-bill/","/learn/business-energy/","/learn/"])
  assert.ok(p.includes('href="'+link+'"'),link);
 for(const phrase of ["AI-generated business scene","not a bakery or customer installation","12 months of bills","before sunrise","commission after your final payment","not a guaranteed saving","energy.gov.au"])
  assert.ok(p.toLowerCase().includes(phrase.toLowerCase()),phrase);
 assert.ok(!/\$\s*[0-9]|\b[0-9]+%\b/.test(p),"No unsourced prices or percentages");
 assert.ok(biz.includes('href="/learn/bakery-energy/"'));
 assert.ok(hub.includes('href="/learn/bakery-energy/"'));
 assert.equal((sitemap.match(/<loc>https:\/\/energywithmark.com.au\/learn\/bakery-energy\/<\/loc>/g)||[]).length,1);
 for(const path of ["/api/","/crm/","/progress/"])assert.ok(robots.includes("Disallow: "+path));
 assert.ok(css.includes("@media(max-width:730px)"));
 assert.ok(css.includes("ai-property-gallery-v2.webp"));
 assert.doesNotMatch(p,/\/api\/enquiries|\/crm\/customers|<script src="https?:/);
});
