import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {withApprovedEmailSignature,APPROVED_EMAIL_SIGNATURE} from "../../functions/owner-signature.mjs";
const read=p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
test("approved company email signature adds required sender details once",()=>{
 for(const x of ["Mark Fitzpatrick","Renewable Energy Specialist","Energy With Mark","Solar • Batteries • Energy Advice","0434 151 237","mark@energywithmark.com.au","energywithmark.com.au"])
  assert.ok(APPROVED_EMAIL_SIGNATURE.includes(x),x);
 const email=withApprovedEmailSignature("Hello,\n\nI checked your bill.");
 assert.match(email,/Kind regards,[\s\S]*Mark Fitzpatrick[\s\S]*energywithmark\.com\.au/);
 assert.equal(withApprovedEmailSignature(email),email);
 assert.equal(withApprovedEmailSignature(""),"");
});
test("legacy sign-offs are replaced, without altering unsubscribe or service text",()=>{
 const body="Hi there,\n\nHere is your review.\n\nRegards,\nMark\nEnergy With Mark";
 const signed=withApprovedEmailSignature(body.replaceAll("\\n","\n"));
 assert.equal((signed.match(/Kind regards,/g)||[]).length,1);
 assert.ok(!signed.includes("Regards,\nMark\nEnergy With Mark"));
 const marketing="Hi,\n\nYou can opt out at https://energywithmark.com.au/api/acquisition-unsubscribe?token=abc\n\nRegards,\nMark\nEnergy With Mark";
 const out=withApprovedEmailSignature(marketing.replaceAll("\\n","\n"));
 assert.ok(out.includes("/api/acquisition-unsubscribe?token=abc"));
 assert.equal((out.match(/0434 151 237/g)||[]).length,1);
});
test("all owned Lark email lanes compose the approved signature at delivery or draft creation",async()=>{
 const files=[
 "functions/api/crm/communications/send.ts","functions/api/crm/communications/draft.ts",
 "functions/api/crm/communications/reply.ts",
 "workers/energy-with-mark-follow-up/src/index.js",
 "workers/energy-with-mark-follow-up/src/acquisition-outreach.js",
 "crm/communications/index.html","communications.js"
 ];
 const data=await Promise.all(files.map(read));
 for(let i=0;i<3;i++) assert.match(data[i],/withApprovedEmailSignature\(typeof input\.body/);
 assert.equal((data[3].match(/withApprovedEmailSignature\(draft\.body\)/g)||[]).length,2);
 assert.match(data[4],/withApprovedEmailSignature\(String\(row\.body\)\)/);
 assert.match(data[5],/signature is added automatically/);
 assert.match(data[6],/approved signature will be added automatically/);
 for(const gate of ["contact_consent","do_not_contact","granted_scopes"]) assert.ok(data[0].includes(gate));
 assert.ok(data[4].includes("acquisitionDraftEligible"));
});
