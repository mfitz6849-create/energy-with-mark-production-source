import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ACQUISITION_EMAIL_STANDARD,createPersonalizedDraft} from "../../functions/acquisition-policy.mjs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const c={id:"11111111-1111-4111-8111-111111111111",status:"active",channel:"email",cta_url:"https://energywithmark.com.au/calculator/"};
const unsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token=abcdefghijklmnopqrstuvwxyz1234567890_-";
const base={organization_name:"Riverside Sports Club",contact_name:"Alex Taylor",sector:"club",source_type:"public_business_source",verified_facts:"The club has a sports hall and meeting rooms."};
const make=p=>createPersonalizedDraft(p,c,unsub);
import {withApprovedEmailSignature} from "../../functions/owner-signature.mjs";
const plain=d=>d.body.split("\nCheers,")[0].replace(/https:\/\/\S+/g,"").replace(/\s+/g," ").trim();
test("approved five-question standard creates a short personal recipient-specific email",()=>{
 const d=make(base);
 assert.deepEqual(ACQUISITION_EMAIL_STANDARD.questions,["who","what","why","when","how"]);
 assert.equal(d.quality.standard,"ewm-five-questions-v1");
 assert.equal(d.quality.reading_target,"Australian Years 5–7");
 assert.ok(d.quality.main_message_word_count>=55&&d.quality.main_message_word_count<=100);
 assert.equal(d.quality.individual_owner_approval_required,true);
 assert.equal(d.quality.source_facts_independently_reverified_by_generator,false);
 assert.match(d.body,/Hi Alex,/);
 assert.match(d.body,/I'm Mark from Energy With Mark/);
 assert.match(d.body,/free, no-obligation look at one recent electricity bill, with plain-English advice/);
 assert.match(d.body,/If nothing needs changing, I'll say so/);
 assert.match(d.body,/club has a sports hall and meeting rooms/);
 assert.match(d.body,/Facility operating hours and who holds the electricity account are worth checking/);
 assert.match(d.body,/Would a free bill review be useful\?/);
 assert.match(d.body,/energywithmark\.com\.au\/free-assessment\/\?request=assessment&ewm_campaign=/);
 const signed=withApprovedEmailSignature(d.body);
 assert.match(signed,/0434 151 237/);
 assert.match(signed,/mark@energywithmark\.com\.au/);
 assert.equal(withApprovedEmailSignature(signed),signed);
 assert.match(d.body,/unsubscribe/i);
 assert.doesNotMatch(d.body,/Research ID|NAT-\d|VIC-MFG-|ABN|rising energy prices/i);
 assert.ok(plain(d).length<720);
});
test("existing consenting household enquiry uses actual prior enquiry rather than fabricating household details",()=>{
 const p={...base,source_type:"customer_reengagement",sector:"home",organization_name:"Alex Taylor",verified_facts:"Existing CRM relationship: solar and battery options."};
 const d=make(p);
 assert.match(d.body,/You got in touch before about solar and battery options/);
 assert.match(d.body,/whether solar or a battery is worth considering for your home/);
 assert.match(d.body,/energywithmark\.com\.au\/calculator\/\?ewm_campaign=/);
 assert.doesNotMatch(d.body,/sports hall|roof size|electricity costs have risen/i);
});
test("works for genuine business production facts without creating cost or savings claims",()=>{
 const p={...base,sector:"business",organization_name:"Example Bakery",contact_name:"",verified_facts:"The bakery makes bread and pastries on site."};
 const d=make(p);
 assert.match(d.body,/Hi there,/);
 assert.match(d.body,/bakery makes bread and pastries on site/);
 assert.match(d.body,/equipment and refrigeration can affect when electricity is used/);
 assert.match(d.body,/free, no-obligation look at one recent electricity bill/);
 assert.doesNotMatch(d.body,/\$\d|save \d|rebate entitlement|your bill is/i);
});
test("research dossier IDs, internal warnings and contact pages never become customer emails",()=>{
 const invalid=[
 "Research ID NAT-00025 — Dubbo bakery, no suitable email, PURPOSE HOLD.",
 "The club publishes its facilities contact page.",
 "The business may save $9000 per year on power.",
 "The club may receive a 20 percent rebate on solar.",
 "The business lists its phone number and contact details.",
 "This site has unverified solar installation and grant allocation.",
 "A public source says 5000 kWh and the contact is omitted.",
 "No useful public information.",
 "Existing CRM relationship: prior enquiry."
 ];
 for(const fact of invalid){
  const customer=fact.startsWith("Existing CRM");
  const p={...base,source_type:customer?"customer_reengagement":"public_business_source",verified_facts:fact};
  assert.throws(()=>make(p),/verified|short|suitable|fit|Confirm|reason|earlier enquiry/i,fact);
 }
});
test("no verified customer-facing fact means no draft, not a generic filler email",()=>{
 assert.throws(()=>make({...base,verified_facts:""}));
 assert.throws(()=>make({...base,verified_facts:"External research dossier needs checking and rewriting before sending."}));
});
test("server treats weak personalization as a business hold, preserving owner approval gate and unchanged sender safeguards",()=>{
 const api=read("../../functions/api/crm/acquisition-workspace.ts");
 const first=api.slice(api.indexOf('if(action==="prepare_draft")'),api.indexOf('if(action==="schedule_reengagement_followup")'));
 assert.match(first,/try\{copy=createPersonalizedDraft\(\{\.\.\.p,\.\.\.\(sourceReason\?\{outreach_why_fact:sourceReason\.fact\}:\{\}\)\},c,unsub\);\}/);
 assert.match(first,/withApprovedEmailSignature\(copy\.body\)/);
 assert.match(first,/return fail\(error instanceof Error\?error.message:/);
 assert.match(first,/personalisation_quality:copy\.quality/);
 assert.match(first,/owner_approval_pending:true/);
 assert.match(first,/prepared_not_authorised_to_send:true/);
 assert.match(first,/,'held',/);
 const worker=read("../../workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
 assert.match(worker,/WHERE c\.status='active' AND c\.channel='email'\s+AND \(\(d\.status='review_ready' AND sent\.id IS NULL\) OR/);
 assert.match(worker,/acquisitionDraftEligible\(row,now\)/);
 assert.match(worker,/crmContactStillEligible\(env,row,now\)/);
});
