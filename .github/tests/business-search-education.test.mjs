import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("new business energy guide is a public, canonical, source-supported page",()=>{
 const page=read("../../learn/business-energy/index.html");
 assert.match(page,/<html lang="en-AU">/);
 assert.match(page,/rel="canonical" href="https:\/\/energywithmark\.com\.au\/learn\/business-energy\/"/);
 for(const name of ["Bakeries and food businesses","Workshops and manufacturing","Farms and rural properties","Sport and community clubs"])
  assert.ok(page.includes(name),name);
 for(const url of [
  "https://www.energy.gov.au/solar/switch-solar-power/solar-businesses",
  "https://www.energy.gov.au/solar/solar-system-design/size-your-solar-system",
  "https://www.energy.gov.au/business/energy-management-business/1-understand-your-energy-use/conduct-energy-audit"
 ])assert.ok(page.includes(url));
 assert.match(page,/source/);
 assert.match(page,/My advice is free|My advice is free to customers/);
 assert.match(page,/qualified installer/);
 assert.match(page,/60-second check/);
 assert.doesNotMatch(page,/NAT-\d{5}|VIC-MFG-\d{3}|info@|research-pulse/);
});
test("Knowledge Hub links to business guide and sitemap lists the canonical public page",()=>{
 const library=read("../../learn/index.html"),sitemap=read("../../sitemap.xml");
 assert.match(library,/href="\/learn\/business-energy\/"/);
 assert.match(sitemap,/https:\/\/energywithmark.com.au\/learn\/business-energy\//);
 assert.doesNotMatch(sitemap,/\/crm\/|\/api\/|\.pages\.dev/);
 const robots=read("../../robots.txt");
 assert.match(robots,/Disallow: \/crm\//);
 assert.match(robots,/Sitemap: https:\/\/energywithmark.com.au\/sitemap.xml/);
});
test("published business education does not turn restricted prospect research into marketing",()=>{
 const site=read("../../learn/business-energy/index.html");
 assert.doesNotMatch(site,/Run108|619 research|239 curated|marketing consent|approved prospect|savings of \$\d/);
 assert.match(site,/not a quote|not a guaranteed|no responsible dollar estimate/i);
});
