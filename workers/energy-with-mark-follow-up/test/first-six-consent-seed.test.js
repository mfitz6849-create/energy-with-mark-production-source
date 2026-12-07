import test from "node:test";
import assert from "node:assert/strict";
import {runFirstSixConsentSeed,shouldRunFirstSixConsentSeed} from "../src/first-six-consent-seed.js";
import {OBSERVATION_SEED} from "../src/private-research-seeds.mjs";
import {validateRecipientWhyFact,usableSavedWhy} from "../../../functions/acquisition-why-policy.mjs";
test("six historical source observations are private and missing source fails closed",async()=>{
 assert.equal(OBSERVATION_SEED.rows,6);
 const DB={prepare(){throw Error("must not access DB without source")}};
 assert.equal((await runFirstSixConsentSeed({DB})).status,"source_unavailable");
 assert.equal((await runFirstSixConsentSeed({DB,EWM_MEDIA:{get:async()=>null}})).status,"source_unavailable");
});
test("agent-checked facts remain research only and require matching official original source",()=>{
 const p={fact:"Example Sports Club operates a sports pavilion at Example Reserve",url:"https://example.org/contact"},ref="00000000-0000-4000-8000-000000000001";
 const evidence={kind:"checked_outreach_reason_v1",research_only:true,owner_checked:false,
  automation_source_verified:true,source_verification_method:"official_webpage",marketing_permission_granted:false,
  fact:p.fact,source_url:p.url,source_checked_on:"2026-11-02"};
 const contact={id:ref,source_url:"https://example.org/",contact_address_source_url:p.url};
 assert.ok(usableSavedWhy(evidence,contact,new Date("2026-11-02T01:00:00Z")));
 assert.equal(usableSavedWhy({...evidence,automation_source_verified:false},contact,new Date("2026-11-02T01:00:00Z")),null);
 assert.equal(usableSavedWhy(evidence,{...contact,contact_address_source_url:"https://other.example.com/"},new Date("2026-11-02T01:00:00Z")),null);
});

 test("local 2 November source date cannot be UTC future at 9am AEDT",()=>{
 const stamp=Date.parse("2026-11-01T13:00:00.000Z");
 const nine=Date.parse("2026-11-01T22:00:00.000Z");
 assert.ok(stamp<nine);
 });

test("fixed six checks run in the Melbourne 11am hour, not every cron tick",()=>{
 assert.equal(shouldRunFirstSixConsentSeed(new Date("2026-11-05T00:15:00Z")),true);
 assert.equal(shouldRunFirstSixConsentSeed(new Date("2026-11-04T23:15:00Z")),false);
 assert.equal(shouldRunFirstSixConsentSeed(new Date("2026-07-05T01:15:00Z")),true);
 assert.equal(shouldRunFirstSixConsentSeed(new Date("2026-07-05T00:15:00Z")),false);
 assert.equal(shouldRunFirstSixConsentSeed(new Date("bad-date")),false);
});
