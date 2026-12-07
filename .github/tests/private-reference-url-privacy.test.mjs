import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const site=read("site.js"),progress=read("progress.js"),bill=read("bill-upload.js");
const robots=read("robots.txt"),analytics=read("public-analytics.js");
const pages=["bill-upload/index.html","progress/index.html"].map(read);
test("new customer progress and bill-upload links never contain an enquiry reference in the URL",()=>{
 for(const source of [site,progress,bill]){
  assert.doesNotMatch(source,/\.href\s*=\s*`?\/(?:progress|bill-upload)\/\?reference=/);
  assert.match(source,/ewm_private_reference_handoff_v1/);
  assert.match(source,/sessionStorage\.setItem\(privateReferenceHandoffKey, reference\)/);
 }
 assert.match(site,/progressLink\.href = "\/progress\/"/);
 assert.match(site,/billLink\.href = "\/bill-upload\/"/);
 assert.match(progress,/upload\.href = "\/bill-upload\/"/);
 assert.match(bill,/progress\.href = "\/progress\/"/);
 assert.doesNotMatch(site,/mailto:mark@energywithmark\.com\.au\?subject=/);
});
test("legacy links remain usable but are removed from browser history; private pages are not indexed or tracked",()=>{
 for(const source of [progress,bill]){
  assert.match(source,/const legacyReference = new URLSearchParams\(location\.search\)\.get\("reference"\)/);
  assert.match(source,/history\.replaceState\(null, "", location\.pathname \+ location\.hash\)/);
  assert.match(source,/sessionStorage\.removeItem\(privateReferenceHandoffKey\)/);
  assert.match(source,/\^EWM-\[0-9A-F\]\{10\}\$/i);
 }
 for(const page of pages){
  assert.match(page,/<meta name="robots" content="noindex, nofollow">/);
  assert.match(page,/<meta name="referrer" content="no-referrer">/);
  assert.doesNotMatch(page,/public-analytics\.js/);
 }
 for(const path of ["/api/","/crm/","/progress/","/bill-upload/"])
  assert.ok(robots.includes("Disallow: "+path));
 assert.ok(!analytics.includes('"/progress/"')&&!analytics.includes('"/bill-upload/"'));
});
