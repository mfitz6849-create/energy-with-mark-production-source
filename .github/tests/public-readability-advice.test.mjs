import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
const read = path => readFileSync(new URL("../../" + path, import.meta.url),"utf8");
const exists = path => existsSync(new URL("../../" + path, import.meta.url));
const sitemap=read("sitemap.xml");
const urls=[...sitemap.matchAll(/<loc>(https:\/\/energywithmark\.com\.au\/[^<]*)<\/loc>/g)].map(x=>x[1]);
const paths=urls.map(u => u==="https://energywithmark.com.au/" ? "index.html":u.replace("https://energywithmark.com.au/","")+"index.html");
const guidePaths=paths.filter(p=>/^learn\/[^/]+\/index\.html$/.test(p));
const previouslyStrong = ["bakery-energy","business-energy","cold-storage-refrigeration-energy","mechanical-workshop-energy","understand-your-bill","solar-battery-rebates-vic-nsw"];
test("all 78 canonical public pages exist, with unique basic metadata",()=>{
 assert.equal(urls.length,78);
 assert.equal(new Set(urls).size,78);
 assert.equal(guidePaths.length,70);
 for(let i=0;i<paths.length;i++){
  const p=paths[i],s=read(p),u=urls[i];
  assert.ok(exists(p),p);
  assert.match(s,/<title[^>]*>[\s\S]+?<\/title>/i,p);
  assert.match(s,/<h1\b/i,p);
  assert.match(s,/<meta name="description" content="[^"]+"/i,p);
  assert.ok(s.includes('rel="canonical" href="'+u+'"'),p+" canonical differs");
 }
});
test("49 guides now contain distinct useful practical advice without duplicated promotion",()=>{
 const titles=new Set();
 let count=0;
 for(const p of guidePaths){
  const s=read(p);
  const m=s.match(/<section class="guide-section ewm-practical-section" aria-labelledby="ewm-practical-audit"><h2 id="ewm-practical-audit">([^<]+)<\/h2><p>([^<]+)<\/p>/);
  if(!m)continue;
  count++;
  assert.ok(m[2].trim().split(/\s+/).length>=36,p+" must contain useful detail");
  assert.ok(!titles.has(m[1]),p+" duplicated guidance heading");
  titles.add(m[1]);
  assert.ok(!s.includes("<strong>Your next step:</strong> <a href=\"/free-assessment/?request=assessment#enquire\">Ask Mark to review"),p+" avoid duplicated CTA");
  assert.ok(s.includes('class="guide-section guide-sources"'),p+" retain official evidence section");
 }
 assert.equal(count,49);
});
test("the 13 incentives guides retain individual advice and existing authored guides remain accessible",()=>{
 const incentivePaths=guidePaths.filter(p=>/\/(?:rebates|.*rebates|.*grants)/.test(p)&&!p.endsWith("/solar-battery-rebates-vic-nsw/index.html"));
 assert.equal(incentivePaths.length,13);
 for(const p of incentivePaths){
  const s=read(p);
  assert.ok(s.includes('id="ewm-practical-title"'),p);
  const lede=(s.match(/<p class="guide-lede">([\s\S]*?)<\/p>/)?.[1]??"").replace(/<[^>]+>/g,"");
  assert.ok(lede.length>90&&!/[a-z]\.[a-z]{2,}/.test(lede),p+" broken opening copy");
 }
 for(const slug of previouslyStrong){
  const s=read("learn/"+slug+"/index.html");
  assert.match(s,/<h1\b/i,slug);
  assert.ok(!s.includes('id="ewm-practical-audit"'),slug+" preserve stronger original page");
 }
});
test("no private URLs in sitemap and safe privacy rules remain",()=>{
 const robots=read("robots.txt");
 for(const p of ["/crm/","/api/","/progress/","/bill-upload/"]){
  assert.ok(robots.includes("Disallow: "+p));
  assert.ok(!urls.some(u=>u.includes("energywithmark.com.au"+p)));
 }
 assert.ok(read("index.html").includes('href="/learn/rebates-and-incentives/"'));
 assert.ok(read("how-it-works/index.html").includes("One check I make:"));
 assert.ok(read("free-assessment/index.html").includes("No power bill ready?"));
 assert.ok(read("energy-check/index.html").includes("which estimates sunlight at a location"));
 assert.ok(read("calculator/index.html").includes("which estimates sunlight at a location"));
});
