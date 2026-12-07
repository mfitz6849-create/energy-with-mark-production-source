import {readPrivateResearch,privateDataTest} from "./private-research-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateRecipientWhyFact} from "../../functions/acquisition-why-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const manifest=JSON.parse(readPrivateResearch("functions/data/acquisition-why-proposals.json")||"null");
const run=JSON.parse(readPrivateResearch("functions/data/national-run108-reviewed.json")||"null");
privateDataTest(test,"candidate inbox contains only uniquely sourced research-only short proposals",()=>{
 assert.equal(manifest.schema,"ewm-acquisition-why-proposals-v1");
 assert.equal(manifest.run,108);
 assert.equal(run.rows.length,619);
 assert.equal(manifest.source_verified_against_live_page,false);
 assert.equal(manifest.contact_or_consent_included,false);
 assert.equal(new Set(manifest.rows.map(x=>x.research_id)).size,manifest.rows.length);
 for(const p of manifest.rows){
  const original=run.rows.find(x=>x.verified_facts.startsWith("Research ID "+p.research_id+" — "));
  assert.ok(original,"missing ID "+p.research_id);
  assert.equal(original.organization_name,p.organization_name);
  assert.equal(original.source_url,p.source_url);
  assert.equal(original.source_checked_at,p.source_checked_on);
  assert.equal(validateRecipientWhyFact(p.fact).ok,true,p.research_id);
  assert.equal(p.owner_checked,false);
  assert.equal(p.permission_recorded,false);
  assert.equal(p.independent_web_check,false);
  assert.ok(!("contact_email" in p)&&!("campaign_id" in p));
 }
});
test("owner-only D1 endpoint confirms exact imported source IDs and approval status",()=>{
 const api=read("../../functions/api/crm/acquisition-why-candidates.ts");
 for(const text of [
  "isOwnerApplicationHost","requireOwner","cache-control",
  'idempotency_key IN (',
  "normalized(item.organization_name)===normalized(p.organization_name)",
  "item.source_url===p.source_url",
  "available_to_review","needs_import","identity_conflict","already_recorded",
  "acquisition_events","checked_outreach_reason_v1","owner_checked===true",
  "automatic_research_model_active:false","automatic_transfer_from_chatgpt_library:false",
  "marketing_permission_granted:false"
 ])assert.ok(api.includes(text),text);
 assert.doesNotMatch(api,/UPDATE acquisition_prospects|INSERT INTO acquisition_outreach_drafts|UPDATE acquisition_campaigns/);
});
test("owner screen uses original source and a single checked reason form, never sends",()=>{
 const client=read("../../crm/acquisition/why-inbox.mjs");
 const source=read("../../crm/acquisition/recipient-why.mjs");
 const html=read("../../crm/acquisition/advanced/index.html");
 assert.match(client,/\/api\/crm\/acquisition-why-candidates/);
 assert.match(client,/ewm:why-proposal-selected/);
 assert.match(client,/source_url:p.source_url/);
 assert.match(client,/p.state==="not_imported"/);
 assert.match(client,/p.state==="already_recorded"/);
 assert.match(source,/addEventListener\("ewm:why-proposal-selected"/);
 assert.match(source,/reason.value=d.suggested_fact/);
 assert.match(source,/checked_exact_source:fd.get/);
 assert.match(html,/id="acq-why-inbox"/);
 assert.match(html,/id="growth-why-form"/);
 assert.match(html,/id="national-staged-start"/);
 assert.doesNotMatch(client,/method:\s*["']POST|\/send\b/);
});
