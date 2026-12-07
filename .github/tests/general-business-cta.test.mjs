import test from "node:test";
import assert from "node:assert/strict";
import {createPersonalizedDraft} from "../../functions/acquisition-policy.mjs";
import {withApprovedEmailSignature} from "../../functions/owner-signature.mjs";
const c={id:"e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506",cta_url:"https://energywithmark.com.au/"};
const unsubscribe="https://energywithmark.com.au/api/acquisition-unsubscribe?token="+("A".repeat(43));
const p={organization_name:"Perrymans",sector:"business",contact_name:"",
 verified_facts:"Perrymans makes artisan bread, celebration cakes, pies and savouries in North Adelaide"};
test("general email uses verified observation, reply-first free review and optional direct form",()=>{
 const draft=createPersonalizedDraft(p,c,unsubscribe);
 assert.match(draft.subject,/Perrymans.*electricity bill question/);
 assert.match(draft.body,/Hi there,/);
 assert.match(draft.body,/Perrymans makes artisan bread/);
 assert.match(draft.body,/bakeries/i);
 assert.match(draft.body,/free, no-obligation/);
 assert.match(draft.body,/If nothing needs changing, I'll say so/);
 assert.match(draft.body,/Simply reply to this email/);
 assert.match(draft.body,/https:\/\/energywithmark\.com\.au\/free-assessment\/\?request=assessment/);
 assert.equal((draft.body.replace(/https:\/\/\S+/g,"").match(/\?/g)||[]).length,1); // one prose question
 assert.equal(draft.body.split(unsubscribe).length-1,1);
 const signed=withApprovedEmailSignature(draft.body);
 assert.equal((signed.match(/Mark Fitzpatrick/g)||[]).length,1);
 assert.equal((signed.match(/0434 151 237/g)||[]).length,1);
 assert.equal(draft.quality.standard,"ewm-five-questions-v1");
});
test("unsupported facts still hold, contact-ready evidence is not weakened",()=>{
 assert.throws(()=>createPersonalizedDraft({...p,verified_facts:"This might be a good candidate for solar"},c,unsubscribe));
});
