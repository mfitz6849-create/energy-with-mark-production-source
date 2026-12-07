import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=async p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
test("quick check: assessment first, optional calculators retained, valid consented CRM handoff",async()=>{
const [page,code,style,home]=await Promise.all(["energy-check/index.html","site.js","public-check-conversion-v11.css","index.html"].map(read));
assert.ok(page.includes('href="/public-check-conversion-v11.css?v=20261104-mobile1"'));
const p=page.slice(page.indexOf('<div id="estimate-actions"'),page.indexOf('</form>',page.indexOf('<div id="estimate-actions"')));
for(const id of ["carry-to-enquiry","detailed-calculator-link","battery-comparison-link","sunspot-link"])assert.equal((p.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
assert.ok(p.indexOf('id="carry-to-enquiry"')<p.indexOf('id="detailed-calculator-link"'));
assert.ok(p.includes('<summary>Explore other calculators and comparisons</summary>'));
assert.ok(p.includes('href="/free-assessment/?from=quick&amp;request=assessment#enquire"'));
assert.ok(p.includes('href="/free-assessment/?from=quick#enquire"'));
assert.ok(p.includes("You'll receive a reference"));
assert.ok(code.includes('carryLink?.addEventListener("click"')&&code.includes('carryQuickInputsToEnquiry()'));
assert.ok(code.includes('fetch("/api/enquiries"')&&code.includes('billLink.href = "/bill-upload/"')&&code.includes('handoffPrivateReference(billLink, body.reference)'));
assert.ok(style.includes('#estimate-actions[hidden]{display:none!important}'));
assert.ok(style.includes('@media(max-width:700px)'));
assert.ok((await read("free-assessment/index.html")).includes('id="enquiry-form"'));
});


test("quick check grid and controls shrink to narrow viewports",async()=>{
const style=await read("public-check-conversion-v11.css");
assert.ok(style.includes("@media(max-width:760px)"));
assert.ok(style.includes("grid-template-columns:minmax(0,1fr)"));
assert.ok(style.includes("#quick-check>*{min-width:0;max-width:100%}"));
assert.ok(style.includes("min-width:0;max-width:100%;width:100%"));
});
