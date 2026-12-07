import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
const routes={
 "/home.html":"/energy-check/",
 "/book.html":"/free-assessment/",
 "/upload-bill.html":"/free-assessment/",
 "/tools.html":"/calculator/",
 "/contact.html":"/free-assessment/",
 "/how-i-get-paid.html":"/how-it-works/",
 "/index.html":"/",
 "/who-i-work-with.html":"/how-it-works/#process-properties-title",
 "/home-energy":"/free-assessment/",
 "/home-energy/":"/free-assessment/",
 "/articles/how-demand-charges-affect-commercial-battery.html":"/learn/business-demand-charges/",
 "/articles/does-battery-mean-whole-home-backup.html":"/learn/battery-backup-blackouts/",
 "/articles/what-information-needed-for-solar-assessment.html":"/learn/free-energy-assessment-what-to-expect/",
 "/learn.html":"/learn/",
 "/articles/is-commercial-battery-worth-it.html":"/learn/commercial-battery-value/",
 "/example-assessment.html":"/learn/free-energy-assessment-what-to-expect/#ewm-decision-title",
 "/articles/how-electricity-tariffs-affect-battery-value.html":"/learn/solar-battery-payback/#ewm-decision-title"
};
test("old indexed static URLs point to their single current 301 destination",async()=>{
 const lines=(await read("_redirects")).split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith("#")).map(s=>s.split(/\s+/));
 const permanent=lines.filter(([, ,status])=>status==="301");
 assert.equal(permanent.length,Object.keys(routes).length);
 assert.equal(new Set(lines.map(([source])=>source)).size,lines.length,"duplicate redirect source");
 for(const [old,dst] of Object.entries(routes)){
  assert.deepEqual(permanent.find(([source])=>source===old),[old,dst,"301"]);
  const [path,fragment]=dst.split("#");
  assert.ok(!Object.hasOwn(routes,path),"redirect chain: "+old);
  const target=path==="/"?"index.html":path.slice(1)+"index.html";
  const html=await read(target);
  assert.match(html,/<html/i);
  if(fragment) assert.ok([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].some(m=>m[1]===fragment),"missing fragment: "+dst);
 }
 assert.ok(!lines.some(([source])=>/^\/(?:api|crm)(?:\/|$)/.test(source)));
});

test("Internal privacy redirects remain separate from historical permanent redirects",async()=>{
 const lines=(await read("_redirects")).split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith("#")).map(s=>s.split(/\s+/));
 const paths=["/workers","/.github","/migrations","/test","/scripts","/docs"].flatMap(x=>[x,x+"/*"]).concat(["/README.md","/.gitignore","/.gitattributes"]);
 const internal=lines.filter(([, ,status])=>status==="302");
 assert.equal(internal.length,paths.length);
 for(const p of paths)assert.deepEqual(internal.find(([src])=>src===p),[p,"/","302"]);
 assert.ok(lines.every(([, ,status])=>["301","302"].includes(status)));
 assert.equal(new Set(lines.map(([src])=>src)).size,lines.length);
 assert.ok(!lines.some(([src])=>/^\/(?:api|crm)(?:\/|$)/.test(src)));
});
