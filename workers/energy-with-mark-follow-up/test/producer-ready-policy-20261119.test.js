import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateCompletedOutreach} from "../src/chatgpt-qualified-handoff.js";
import {larkHistoryCurrent} from "../src/acquisition-outreach.js";
import {evaluateOutreachEligibility} from "../../../functions/acquisition-policy.mjs";
import {policyPermitsProspect} from "../../../functions/campaign-autopilot-policy.mjs";
import {renderCampaignMessage,GAME_ON_MESSAGE_CAMPAIGN_ID} from "../../../functions/campaign-message.mjs";

const now=new Date("2026-11-19T03:00:00Z");
const b2b=()=>({
 business:"Example Bakery",email:"office@example-bakery.com",sector:"business",
 website:"https://example-bakery.com/",state:"VIC",role:"business enquiries",contact_name:"",
 source_url:"https://example-bakery.com/about",email_source_url:"https://example-bakery.com/contact",
 checked_at:"2026-11-19",why:"Example Bakery supplies fresh bread to local shops every morning",
 contact_basis:"verified_business_relevance",
 contact_evidence:"The first-party business contact page lists this address for enquiries and does not carry an objection to commercial messages.",
 role_relevance:"Published office enquiries can receive business electricity-cost advice relevant to the business operation.",
 source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,
 recipient_role_relevance_confirmed:true,public_evidence_type:"first_party_contact_page",
 subject:"Example Bakery – a quick electricity bill question",
 body:"Hi there,\n\nI'm Mark from Energy With Mark. I saw that Example Bakery supplies fresh bread to local shops each morning. I'd like to offer a free, no-obligation electricity bill review to see whether your plan, solar or a battery deserves a closer look. If nothing needs changing, I'll say so. Would a quick bill review be useful?"
});

test("Unnamed published role contact is a valid finished V1 producer handoff",()=>{
 const checked=validateCompletedOutreach(b2b(),now);
 assert.equal(checked.ok,true,checked.reason);
 assert.equal(checked.prospect.contact_name,null);
 assert.equal(checked.prospect.contact_basis,"verified_business_relevance");
 assert.match(checked.body,/Hi there,/);
});
test("Missing lawful basis or source safeguards cannot become send ready",()=>{
 const good=b2b();
 assert.equal(validateCompletedOutreach({...good,contact_basis:"none"},now).ok,false);
 assert.equal(validateCompletedOutreach({...good,no_solicitation_statement_checked:false},now).ok,false);
 assert.equal(validateCompletedOutreach({...good,source_verified_by_chatgpt:false},now).ok,false);
});
test("CRM checks supplied legal evidence, not another site research pass",()=>{
 const checked=validateCompletedOutreach(b2b(),now);
 assert.equal(checked.ok,true);
 const campaign={status:"active",channel:"email"};
 assert.equal(evaluateOutreachEligibility({...checked.prospect,contact_suppressed:0},campaign,now).eligible,true);
 assert.equal(evaluateOutreachEligibility({...checked.prospect,contact_basis:"none",contact_suppressed:0},campaign,now).eligible,false);
 assert.equal(evaluateOutreachEligibility({...checked.prospect,contact_suppressed:1},campaign,now).eligible,false);
});
test("Game On greeting supports unnamed contacts using the existing approved template",()=>{
 const campaign={id:GAME_ON_MESSAGE_CAMPAIGN_ID};
 const p={organization_name:"Example Cricket Club",contact_name:null};
 const e=renderCampaignMessage(campaign,p,"the club operates junior and senior cricket teams at its community ground","https://energywithmark.com.au/api/acquisition-unsubscribe?token=ABCabc123");
 assert.match(e.body,/^Hi there,/);
 assert.match(e.subject,/Game On funding/);
 assert.match(e.body,/unsubscribe:/);
});
test("Campaign release requires exact standing authority, expiry and sector",()=>{
 const campaign={id:GAME_ON_MESSAGE_CAMPAIGN_ID,status:"active",channel:"email",objective:"Early energy review for Australian community sporting clubs",cta_url:"https://energywithmark.com.au/"};
 const policy={campaign_id:GAME_ON_MESSAGE_CAMPAIGN_ID,status:"active",sector:"club",source_restriction:"public_business_source",template_version:"ewm-five-questions-v1",objective:campaign.objective,cta_url:campaign.cta_url,approved_at:"2026-11-09T00:00:00Z",expires_at:"2026-12-09T00:00:00Z"};
 const p={sector:"club",source_type:"public_business_source"};
 assert.equal(policyPermitsProspect(policy,p,campaign,now),true);
 assert.equal(policyPermitsProspect({...policy,status:"paused"},p,campaign,now),false);
 assert.equal(policyPermitsProspect({...policy,expires_at:"2026-11-18T00:00:00Z"},p,campaign,now),false);
 assert.equal(policyPermitsProspect(policy,{...p,sector:"business"},campaign,now),false);
});
test("Stale Lark history is a GLOBAL operational hold, not invalid contact evidence",()=>{
 assert.equal(larkHistoryCurrent({last_synced_at:"2026-11-18T03:01:00Z"},now),true);
 assert.equal(larkHistoryCurrent({last_synced_at:"2026-11-13T21:00:59.508Z"},now),false);
 assert.equal(larkHistoryCurrent({last_synced_at:null},now),false);
});
test("New Game On handoff cannot silently import incomplete research-only records",()=>{
 const s=readFileSync(new URL("../src/gameon-outreach-preview.js",import.meta.url),"utf8");
 assert.match(s,/if\(!why\)return \{status:"held",reason:"producer_verified_first_party_fact_missing"\}/);
 assert.match(s,/if\(!autoEligible\)return \{status:"held",reason:"current_gameon_campaign_authorisation_unavailable"\}/);
 assert.doesNotMatch(s,/research_held/);
 assert.match(s,/source_transfer_batch/);
});
