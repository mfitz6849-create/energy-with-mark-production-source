import test from "node:test";
import assert from "node:assert/strict";
import {
 GAME_ON_DEFAULT_MESSAGE, GAME_ON_MESSAGE_CAMPAIGN_ID,
 validateCampaignMessage,validateGameOnMessage,campaignMessage,messageForEditor,renderCampaignMessage
} from "../../functions/campaign-message.mjs";
const unsub="https://energywithmark.com.au/api/acquisition-unsubscribe?token=unique-token-abc0123";
const p={organization_name:"Point Cook Centrals Cricket Club",contact_name:"",verified_facts:"Point Cook Centrals lists Featherbrook and Alamanda reserves as home grounds"};
test("Game On defaults to the required funding message, without changing sending policy",()=>{
 const c={id:GAME_ON_MESSAGE_CAMPAIGN_ID,status:"research",send_share:0,sending:"not_authorised"};
 assert.equal(validateCampaignMessage(GAME_ON_DEFAULT_MESSAGE.subject,GAME_ON_DEFAULT_MESSAGE.body),null);
 assert.equal(validateGameOnMessage(GAME_ON_DEFAULT_MESSAGE.subject,GAME_ON_DEFAULT_MESSAGE.body),null);
 const out=renderCampaignMessage(c,p,p.verified_facts,unsub);
 assert.match(out.subject,/Game On funding.*Point Cook Centrals.*Round 2/);
 for(const phrase of ["Game On: Teaming Up for Climate Action","$25,000 to $100,000","early 2027","several clubs","Round 1","closed ahead of schedule","order they were received","free, no-obligation initial review"]){
  assert.ok(out.body.includes(phrase),phrase);
 }
 assert.equal(out.revision,1);
 assert.equal(out.body.split("unsubscribe:").length,2);
 assert.equal(c.status,"research");
 assert.equal(c.send_share,0);
});
test("Copy edits are scoped to the selected campaign and are versioned",()=>{
 const first={id:GAME_ON_MESSAGE_CAMPAIGN_ID,email_message:{revision:2,
  subject:"Game On funding opportunity for {{club_name}} – Round 2",body:GAME_ON_DEFAULT_MESSAGE.body}};
 const other={id:"another-campaign"};
 const updated=renderCampaignMessage(first,p,p.verified_facts,unsub);
 assert.match(updated.subject,/Game On funding opportunity for Point Cook Centrals Cricket Club – Round 2/);
 assert.equal(updated.revision,2);
 assert.equal(campaignMessage(other),null);
 assert.equal(renderCampaignMessage(other,p,p.verified_facts,unsub),null);
});
test("Invalid template tokens and embedded unsubscribe are rejected",()=>{
 assert.match(validateCampaignMessage("Hello {{bad}}",GAME_ON_DEFAULT_MESSAGE.body),/only/);
 assert.match(validateCampaignMessage(GAME_ON_DEFAULT_MESSAGE.subject,GAME_ON_DEFAULT_MESSAGE.body+"\nunsubscribe: https://example.com"),/unsubscribe/);
 assert.match(validateCampaignMessage("Too short",GAME_ON_DEFAULT_MESSAGE.body),/subject/);
});
test("Game On campaign copy cannot be saved without its required funding sections and single question",()=>{
 assert.match(validateGameOnMessage("A quick question for {{club_name}}",GAME_ON_DEFAULT_MESSAGE.body),/Game On funding/);
 assert.match(validateGameOnMessage(GAME_ON_DEFAULT_MESSAGE.subject,
  GAME_ON_DEFAULT_MESSAGE.body.replace("Round 2 is expected to open in early 2027, with final funding amounts and conditions still to be confirmed.","Round 2 opens soon.")),/expected Round 2 timing/);
 assert.match(validateGameOnMessage(GAME_ON_DEFAULT_MESSAGE.subject,
  GAME_ON_DEFAULT_MESSAGE.body.replace("Round 1 closed ahead of schedule because of high demand.","Round 1 closed.")),/early closure/);
 assert.match(validateGameOnMessage(GAME_ON_DEFAULT_MESSAGE.subject,
  GAME_ON_DEFAULT_MESSAGE.body.replace("Would a free, no-obligation initial review of any facilities or electricity accounts {{club_name}} is responsible for be useful?","Would you like to talk?")),/free initial review offer/);
 assert.match(validateGameOnMessage(GAME_ON_DEFAULT_MESSAGE.subject,
  GAME_ON_DEFAULT_MESSAGE.body+" Could I call you?"),/one simple question/);
});
test("An older noncompliant saved template stays visible for editing while generation fails safe to the approved default",()=>{
 const old={id:GAME_ON_MESSAGE_CAMPAIGN_ID,email_message:{revision:7,
  subject:"A quick energy question for {{club_name}}",body:"Hi {{first_name}},\n\nI saw your club and can help review energy costs. Please let me know whether you would like a solar discussion sometime this year."}};
 assert.equal(campaignMessage(old).revision,GAME_ON_DEFAULT_MESSAGE.revision);
 assert.equal(messageForEditor(old).revision,7);
 assert.match(messageForEditor(old).subject,/quick energy question/);
});
test("A Game On first-contact draft is held unless it has a verified relevant club fact",()=>{
 assert.throws(()=>renderCampaignMessage({id:GAME_ON_MESSAGE_CAMPAIGN_ID},p,"unverified maybe useful",unsub),/verified, relevant club fact/);
});
test("Game On rendering adds one signature and the existing recipient-specific unsubscribe link once",()=>{
 const out=renderCampaignMessage({id:GAME_ON_MESSAGE_CAMPAIGN_ID},p,p.verified_facts,unsub);
 assert.match(out.body,/I noticed Point Cook Centrals lists Featherbrook and Alamanda reserves as home grounds\./);
 assert.ok(out.body.includes("Australian Government funding program helping eligible sporting clubs improve their facilities through upgrades such as solar, batteries and energy-efficient equipment."));
 assert.ok(out.body.includes("Round 2 is expected to open in early 2027, with final funding amounts and conditions still to be confirmed."));
 assert.match(out.body,/Round 1 closed ahead of schedule because of high demand[\s\S]*applications were considered in the order they were received[\s\S]*Applying early did not guarantee funding/);
 assert.match(out.body,/facilities, buildings or electricity accounts Point Cook Centrals Cricket Club controls/);
 assert.match(out.body,/free, no-obligation initial review of any facilities or electricity accounts Point Cook Centrals Cricket Club is responsible for/);
 assert.match(out.body,/Cheers,[\s\S]*Mark Fitzpatrick/);
 assert.equal(out.body.split("Mark Fitzpatrick").length-1,1);
 assert.equal(out.body.split(unsub).length-1,1);
 assert.ok(out.body.endsWith(unsub));
 assert.doesNotMatch(out.body,/\*\*|\[|\]\(/);
});
test("Unsubscribe is required and must be issued by the CRM",()=>{
 assert.throws(()=>renderCampaignMessage({id:GAME_ON_MESSAGE_CAMPAIGN_ID},p,p.verified_facts,"https://malicious.example/unsubscribe"),/recipient-specific/);
});

test("revision 6 Game On copy requires the Round 1 funding range, conditional ordering and one personalised question",()=>{
 const c={id:GAME_ON_MESSAGE_CAMPAIGN_ID,email_message:{revision:6,
  subject:GAME_ON_DEFAULT_MESSAGE.subject,body:GAME_ON_DEFAULT_MESSAGE.body}};
 assert.equal(campaignMessage(c).revision,6);
 const rendered=renderCampaignMessage(c,{...p,contact_name:"Sean"},p.verified_facts,unsub);
 assert.match(rendered.body,/Hi Sean,[\s\S]*I noticed Point Cook Centrals/);
 assert.match(rendered.body,/In Round 1, grants of \$25,000 to \$100,000/);
 assert.match(rendered.body,/final funding amounts and conditions still to be confirmed/);
 assert.match(rendered.body,/applications were considered in the order they were received, provided they met the program requirements/);
 assert.match(rendered.body,/Having quotes, necessary approvals and supporting documentation ready/);
 assert.match(rendered.body,/facilities or electricity accounts Point Cook Centrals Cricket Club is responsible for/);
 assert.equal((rendered.body.split("If you\'d rather not receive another email from me")[0].match(/\?/g)||[]).length,1);
 assert.equal((rendered.body.match(/Mark Fitzpatrick/g)||[]).length,1);
 assert.equal(rendered.body.split(unsub).length-1,1);
 for(const missing of [
  ["In Round 1, grants of $25,000 to $100,000 were available to eligible clubs.","Round 1 grants were available."],
  ["final funding amounts and conditions still to be confirmed","funding is certain"],
  ["provided they met the program requirements","regardless of eligibility"],
  ["Having quotes, necessary approvals and supporting documentation ready before applications open","Start soon"]
 ]){
  assert.ok(validateGameOnMessage(c.email_message.subject,c.email_message.body.replace(missing[0],missing[1])),missing[0]);
 }
});
