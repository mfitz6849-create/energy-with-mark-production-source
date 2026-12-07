import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {validRecoverySource,recoverReviewedClubsForGameOn} from "../src/gameon-club-recovery.js";
import {renderCampaignMessage,GAME_ON_MESSAGE_CAMPAIGN_ID} from "../../../functions/campaign-message.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {messageForNativeLarkSignature} from "../../../functions/manual-webmail-signature.mjs";
const now=new Date("2026-11-16T03:30:00Z");
const base={sector:"club",status:"qualified",source_type:"public_business_source",
 contact_suppressed:0,original_status:"review_ready",
 original_created_by:"system:chatgpt-qualified-handoff",
 original_campaign_id:"e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506",
 original_release_action:"upstream_owner_authorized_release",
 original_release_created_by:"system:chatgpt-qualified-handoff",
 original_release_hash:"a".repeat(64),original_body_sha256:"a".repeat(64),
 crm_person_id:null,crm_opportunity_id:null,contact_email:"office@club.example.au",
 contact_basis:"verified_business_relevance",contact_evidence:"Exact official contact address",
 contact_expectation_evidence:"Relevant club operations contact",
 source_checked_at:"2026-11-09T00:00:00.000Z"};
test("only untouched released unsent qualified sporting clubs may be reconsidered",()=>{
 assert.equal(validRecoverySource(base,now),true);
 for(const change of [
  {sector:"business"},{status:"needs_permission"},{contact_suppressed:1},
  {original_status:"held"},{original_created_by:"another"},
  {original_campaign_id:"other"},{original_release_action:"not_owner_authorized"},
  {original_release_created_by:"another"},
  {original_release_hash:"b".repeat(64)},{crm_person_id:"person"},
  {contact_email:"bad-address"},{contact_basis:"none"},{contact_evidence:""},
  {contact_expectation_evidence:null},{source_checked_at:"2026-01-01T00:00:00Z"}
 ])assert.equal(validRecoverySource({...base,...change},now),false,JSON.stringify(change));
});
test("no approved R2 campaign plan means recovery cannot grant send authority",async()=>{
 const result=await recoverReviewedClubsForGameOn({
  EWM_MEDIA:{get:async()=>null},
  DB:{prepare(){return {bind(){return {first:async()=>null}}}}}
 },now);
 assert.equal(result.status,"approved_gameon_scope_unavailable");
 assert.equal(result.created,0);
 assert.equal(result.external_sent,0);
});
test("current Game On approved copy retains original hash and supports portrait Lark signature",()=>{
 const campaign={id:GAME_ON_MESSAGE_CAMPAIGN_ID};
 const unsubscribe="https://energywithmark.com.au/api/acquisition-unsubscribe?token=abc123_def";
 const draft=renderCampaignMessage(campaign,{organization_name:"Verified Club"},
  "operates a clubhouse and dining facility alongside sporting activities",unsubscribe);
 const original=withApprovedEmailSignature(draft.body);
 const manual=messageForNativeLarkSignature(original);
 assert(manual);
 assert(manual.includes("Round 2"));
 assert(manual.includes(unsubscribe));
 assert(!manual.includes("Mark Fitzpatrick"));
 assert(!manual.includes("Renewable Energy Specialist"));
 assert.equal(original,draft.body);
 assert.equal(messageForNativeLarkSignature(original.replace(unsubscribe,unsubscribe+"?unexpected=1")),null);
});
test("game on recovery writes no external mail and holds old draft only after replacement",async()=>{
 const source=await readFile(new URL("../src/gameon-club-recovery.js",import.meta.url),"utf8");
 assert.match(source,/usableSavedWhy/);
 assert.match(source,/policyPermitsProspect/);
 assert.match(source,/campaignSendShare/);
 assert.match(source,/evaluateOutreachEligibility/);
 assert.match(source,/contact_suppressed=0/);
 assert.match(source,/NOT EXISTS\(SELECT 1 FROM acquisition_outreach_deliveries/);
 assert.match(source,/campaign_policy_auto_release/);
 assert.match(source,/INSERT OR IGNORE INTO acquisition_unsubscribe_tokens/);
 assert.match(source,/INSERT OR IGNORE INTO acquisition_outreach_drafts/);
 assert.match(source,/INSERT OR IGNORE INTO acquisition_events/);
 assert.match(source,/UPDATE acquisition_outreach_drafts SET status='held'/);
 assert.doesNotMatch(source,/open-apis\/mail|\/drafts\/.*\/send|fetch\(/);
});
