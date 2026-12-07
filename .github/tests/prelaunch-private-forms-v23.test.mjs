import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
test("sensitive bill uploads and enquiry progress requests are never intended for search indexing",async()=>{
 for(const p of ["bill-upload/index.html","progress/index.html"]){
  const html=await read(p);
  assert.match(html,/<meta name="robots" content="noindex, nofollow">/);
  assert.match(html,/<meta name="referrer" content="no-referrer">/);
 }
});
test("privacy measures preserve the actual contact, bill submission and return workflows",async()=>{
 const [bill,progress,privacy]=await Promise.all(["bill-upload/index.html","progress/index.html","privacy/index.html"].map(read));
 assert.ok(bill.includes('id="bill-upload-form"'));
 assert.ok(bill.includes('name="storage_consent"'));
 assert.ok(bill.includes('href="/privacy"'));
 assert.ok(progress.includes('id="progress-form"'));
 assert.ok(privacy.includes('https://energywithmark.com.au/privacy/'));
});
