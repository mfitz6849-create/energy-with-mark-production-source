import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normaliseBrowserObservation,assuranceBrowserKey}
 from "../../functions/operational-assurance-browser.mjs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const at=new Date("2026-11-07T00:00:20Z");
const input=(section,results)=>({schema:"ewm-assurance-owner-browser-v1",
 section,observed_at:"2026-11-07T00:00:00Z",results});
const social={queue_readable:true,receipts_readable:true,
 ready_count:0,receipts_count:2,zip_controls_hidden:true,
 next_action_visible:true,receipt_details_visible:true};
const business={today_summary_loaded:true,business_performance_loaded:true,
 agent_operations_loaded:true,dashboard_stats_rendered:true};

test("Actual saved Social Champ receipt readback and hidden empty ZIP qualify only as PARTIAL signed-in evidence",()=>{
 const result=normaliseBrowserObservation(input("social_work",social),at);
 assert.equal(result.ok,true);
 assert.equal(result.observed_result,"owner_browser_part_completed");
 assert.equal(result.results.receipts_count,2);
 assert.equal(result.results.ready_count,0);
 assert.equal(result.workflows_certified,0);
 assert.match(result.provenance,/not_independent_provider_proof/);
 assert.equal(assuranceBrowserKey("social_work"),"operational-assurance/v1/browser/social_work.json");
});
test("A broken empty queue button, missing receipt text or failing API is never marked healthy",()=>{
 for(const override of [
  {zip_controls_hidden:false},{next_action_visible:false},
  {receipts_readable:false},{receipt_details_visible:false},
  {queue_readable:false}
 ]){
  const result=normaliseBrowserObservation(input("social_work",{...social,...override}),at);
  assert.equal(result.ok,true);
  assert.equal(result.observed_result,"owner_browser_needs_attention");
 }
 const ready={...social,ready_count:1,zip_controls_hidden:false,next_action_visible:false};
 assert.equal(normaliseBrowserObservation(input("social_work",ready),at).observed_result,
  "owner_browser_part_completed");
 assert.equal(normaliseBrowserObservation(input("social_work",
  {...ready,zip_controls_hidden:true}),at).observed_result,"owner_browser_needs_attention");
});
test("My Business uses its current period endpoints without a second assurance query",()=>{
 assert.equal(normaliseBrowserObservation(input("business_overview",business),at).observed_result,
  "owner_browser_part_completed");
 assert.equal(normaliseBrowserObservation(input("business_overview",
  {...business,agent_operations_loaded:false}),at).observed_result,
  "owner_browser_needs_attention");
 const js=read("crm/business/business.mjs");
 assert.match(js,/read\("\/api\/crm\/business-overview\?period="\+mode\)/);
 assert.match(js,/read\("\/api\/crm\/business-performance"\)/);
 assert.doesNotMatch(js,/recordOwnerBusinessObservation|\/api\/crm\/operational-assurance-observation/);
 assert.match(read("crm/business/index.html"),/business\.mjs\?v=20261110-social-reconciliation1/);
});
test("Reject forged, stale, oversized and personal-data-rich observations; store only whitelisted fields",()=>{
 assert.equal(normaliseBrowserObservation(input("unknown",social),at).ok,false);
 assert.equal(normaliseBrowserObservation({...input("social_work",social),
  observed_at:"2026-11-06T23:50:00Z"},at).ok,false);
 assert.equal(normaliseBrowserObservation(input("social_work",{...social,receipts_count:500}),at).ok,false);
 assert.equal(normaliseBrowserObservation(input("business_overview",{...business,
  dashboard_stats_rendered:"true"}),at).ok,false);
 const rich={...social,recipient_email:"private@example.com",customer_name:"hidden",
  provider_post_id:"private-provider-id",message_body:"secret"};
 const normalized=normaliseBrowserObservation(input("social_work",rich),at);
 assert.equal(normalized.ok,true);
 assert.equal(JSON.stringify(normalized).includes("private@example.com"),false);
 assert.equal(JSON.stringify(normalized).includes('"customer_name":"hidden"'),false);
 assert.equal(JSON.stringify(normalized).includes("private-provider-id"),false);
});
test("Owner-only API rate limits writes and never alters CRM D1 or provider schedules",()=>{
 const endpoint=read("functions/api/crm/operational-assurance-observation.ts");
 const assurance=read("functions/api/crm/operational-assurance.ts");
 const socialJS=read("crm/social/direct-work-handoff.mjs");
 const dashboard=read("crm/business/operational-assurance.mjs");
 assert.match(endpoint,/isOwnerApplicationHost/);
 assert.match(endpoint,/requireOwner/);
 assert.match(endpoint,/request\.headers\.get\("origin"\)/);
 assert.match(endpoint,/env\.EWM_MEDIA\.head\(key\)/);
 assert.match(endpoint,/existing\?\.customMetadata\?\.slot===slot/);
 assert.match(endpoint,/env\.EWM_MEDIA\.put\(key/);
 assert.match(endpoint,/workflows_certified:0/);
 assert.doesNotMatch(endpoint,/env\.DB\.prepare/);
 assert.doesNotMatch(endpoint,/email|phone|customer_name|attachment|bill_data|body_text/);
 assert.match(assurance,/browser_observations/);
 assert.match(assurance,/readOwnerBrowserObservations/);
 assert.match(dashboard,/owner_browser_part_completed/);
 assert.match(socialJS,/receiptEvidence=\{readable:true,count:receipts\.length\}/);
 assert.match(socialJS,/queueEvidence=\{readable:true,count:data\.ready\.length\}/);
 assert.match(socialJS,/recordLiveOwnerEvidence\(\)/);
 assert.match(read("crm/social/index.html"),/direct-work-handoff\.mjs\?v=20261110-social-reconciliation1/);
});
