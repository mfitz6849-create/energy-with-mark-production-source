import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const root=new URL('../../learn/',import.meta.url);
const guides=readdirSync(root,{withFileTypes:true}).filter(x=>x.isDirectory()&&existsSync(new URL(x.name+'/index.html',root))).map(x=>'learn/'+x.name+'/index.html');
const newGuides=["learn/rebates-and-incentives/index.html","learn/australian-government-battery-rebates/index.html","learn/australian-government-solar-rebates/index.html","learn/solar-battery-grants-business/index.html","learn/solar-energy-grants-sporting-clubs/index.html","learn/solar-battery-rebates-act/index.html","learn/solar-battery-rebates-northern-territory/index.html","learn/solar-battery-rebates-nsw/index.html","learn/solar-battery-rebates-queensland/index.html","learn/solar-battery-rebates-south-australia/index.html","learn/solar-battery-rebates-tasmania/index.html","learn/solar-battery-rebates-victoria/index.html","learn/solar-battery-rebates-western-australia/index.html"];
test('homepage links directly to national incentives with an understandable invitation',()=>{
const s=read('index.html'); assert.match(s,/<p class="ewm-home-rebate-link">/);assert.match(s,/href="\/learn\/rebates-and-incentives\/"/);assert.match(s,/Find support in your state or territory/);assert.match(read('site.css'),/\.ewm-public \.ewm-home-rebate-link\{/);
});
test('all thirteen incentive guides have distinctive decision help and corrected leads',()=>{
assert.equal(newGuides.length,13);
const all=new Set();
for(const p of newGuides){
const s=read(p); assert.match(s,/<section class="guide-section ewm-practical-section"/,p);const lead=(s.match(/<p class="guide-lede">([\s\S]*?)<\/p>/)?.[1]||'').replace(/<[^>]+>/g,'').trim();
assert.ok(lead.length>100,p);assert.ok(!/\.[a-z]/.test(lead),p+' damaged lead');const h=s.match(/<h2 id="ewm-practical-title">([^<]+)<\/h2>/)?.[1];
assert.ok(h&&!all.has(h),p+' requires distinctive section');all.add(h);
assert.match(s,/<p class="ewm-practical-note">/,p);assert.match(s,/Check the relevant official government or regulator source/,p);assert.match(s,/href="\/free-assessment\/\?request=assessment#enquire"/,p);
assert.match(s,/<link rel="canonical" href="https:\/\/energywithmark.com.au\/learn\//,p);
}}
);
test('preserve guide inventory and private indexing rules',()=>{
 assert.equal(guides.length,70);
 const sitemap=read('sitemap.xml');assert.equal((sitemap.match(/<loc>/g)||[]).length,78);
 for(const p of guides)assert.ok(sitemap.includes("https://energywithmark.com.au/"+p.replace(/index\.html$/,"")),p+" not indexed in sitemap");
 const robots=read('robots.txt');for(const p of ['/crm/','/api/','/progress/','/bill-upload/'])assert.ok(robots.includes('Disallow: '+p));
});
