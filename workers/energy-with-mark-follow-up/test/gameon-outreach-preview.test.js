import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {GAME_ON_CAMPAIGN_ID,initialPlan} from "../../../functions/campaign-directions.mjs";
import {parseCampaignOutreachPreview} from "../src/campaign-outreach-preview.js";
import {inspectGameOnPreview,parseGameOnPreview} from "../src/gameon-outreach-preview.js";

const batchId="71cc83bd-2733-4423-a9fe-30818402c48d";
const makePlan=()=>{const p=initialPlan();p.revision=12;return p;};
const contact=()=>({
 business:"Example Cricket Club",email:"president@example-cricket.org.au",
 contact_name:"Alex",role:"Club President",website:"https://example-cricket.org.au/",
 sector:"club",state:"VIC",source_url:"https://example-cricket.org.au/about",
 email_source_url:"https://example-cricket.org.au/contact",checked_at:"2026-11-10",
 why:"Example Cricket Club lists junior and senior cricket teams and its community home ground.",
 contact_basis:"verified_business_relevance",
 contact_evidence:"The first-party club contact page publishes this address for club enquiries and shows no no-solicitation notice.",
 role_relevance:"The published club president handles facility and committee matters relevant to an optional energy review.",
 source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,
 recipient_role_relevance_confirmed:true,public_evidence_type:"first_party_contact_page",
 subject:"Game On funding – getting Example Cricket Club ready for Round 2",
 body:"Hi Alex, I'm Mark from Energy With Mark. I noticed the club lists junior and senior cricket teams at its community ground. Game On funding may support eligible facility improvements, and Round 2 is expected in early 2027. I can offer a free initial review to discuss preparation. Would that be useful?"
});
const makePacket=(plan,patch={})=>({
 schema:"ewm-gameon-qualified-preview-v2",batch_id:batchId,
 campaign_id:GAME_ON_CAMPAIGN_ID,instruction_revision:plan.revision,
 producer_checks_complete:true,contacts:[contact()],...patch
});
const makeMessage=(subject="EWM GAMEON OUTREACH PREVIEW V2 "+batchId)=>({
 message_id:"test-internal-gameon-v2",subject,
 head_from:{mail_address:"mark.fitzpatrick@classaenergy.com.au"},
 to:[{mail_address:"mark@energywithmark.com.au"}]
});
const body=packet=>JSON.stringify(packet);

test("dedicated Game On V2 handoff passes current revision and unchanged V1 contact readiness",()=>{
 const plan=makePlan();
 const checked=inspectGameOnPreview(makeMessage(),body(makePacket(plan)),plan,new Date("2026-11-10T00:00:00Z"));
 assert.equal(checked.ok,true);
 assert.equal(checked.packet.schema,"ewm-gameon-qualified-preview-v2");
 assert.equal(checked.contacts.length,1);
 assert.equal(checked.contacts[0].checked.ok,true);
 assert.equal(checked.contacts[0].checked.prospect.sector,"club");
});

test("stale Game On direction revisions are held before intake",()=>{
 const plan=makePlan();
 const packet=makePacket(plan,{instruction_revision:11});
 const checked=inspectGameOnPreview(makeMessage(),body(packet),plan,new Date("2026-11-10T00:00:00Z"));
 assert.equal(checked.ok,false);
 assert.equal(checked.reason,"stale_instruction_revision");
});

test("generic campaign subjects and schemas cannot enter the Game On route",()=>{
 const plan=makePlan();
 const campaignSubject="EWM CAMPAIGN OUTREACH PREVIEW V2 "+batchId;
 const gameonBody=body(makePacket(plan));
 const dedicated=parseGameOnPreview(makeMessage(campaignSubject),gameonBody);
 assert.equal(dedicated.ok,false);
 assert.equal(dedicated.ignore,true);

 const genericSchema=makePacket(plan,{schema:"ewm-campaign-qualified-preview-v2"});
 const genericResult=parseCampaignOutreachPreview(makeMessage(campaignSubject),body(genericSchema));
 assert.equal(genericResult.ok,false);
 assert.equal(genericResult.reason,"gameon_requires_dedicated_v2");
});

test("current Game On V2 packet is explicitly connected to the live inbox processor",()=>{
 const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
 assert.match(source,/processGameOnOutreachPreviews/);
 const generic=readFileSync(new URL("../src/campaign-outreach-preview.js",import.meta.url),"utf8");
 assert.match(generic,/gameon_requires_dedicated_v2/);
});
