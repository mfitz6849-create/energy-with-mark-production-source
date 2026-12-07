import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");

test("Owner preview renders only the saved Game On template against an existing unsent draft",()=>{
 const endpoint=read("functions/api/crm/campaign-message-preview.ts");
 const ui=read("crm/acquisition/campaigns.mjs");
 assert.match(endpoint,/requireOwner/);
 assert.match(endpoint,/isOwnerApplicationHost/);
 assert.match(endpoint,/campaign_id.*GAME_ON_MESSAGE_CAMPAIGN_ID/);
 assert.match(endpoint,/FROM acquisition_outreach_drafts/);
 assert.match(endpoint,/d\.status IN \('held','review_ready'\)/);
 assert.match(endpoint,/follow_up_number=0/);
 assert.match(endpoint,/acquisition-unsubscribe\\\?token/);
 assert.match(endpoint,/preview_only:true,saved:false,external_email_sent:false/);
 assert.match(endpoint,/renderCampaignMessage\(campaign,row,row\.verified_facts,unsubscribeUrl\)/);
 assert.doesNotMatch(endpoint,/INSERT INTO|UPDATE acquisition_|DELETE FROM|sendEmail\(|sendProspect\(/i);
 assert.match(ui,/Test new Game On V2 generation \(preview only\)/);
 assert.match(ui,/&test_v2=1/);
 assert.match(endpoint,/inspectGameOnPreview\(internalMessage,JSON\.stringify\(packet\),plan,new Date\(\)\)/);
 assert.match(endpoint,/renderCampaignMessage\(inspected\.campaign,checked\.prospect,\s*checked\.prospect\.verified_facts,unsubscribeUrl\)/);
 assert.match(endpoint,/if\(!Object\.values\(checks\)\.every\(Boolean\)\)/);
 assert.match(endpoint,/preview_only:true,test_only:true,saved:false,prospect_created:false,\s*external_email_sent:false/);
 assert.match(ui,/api\/crm\/campaign-message-preview\?campaign_id=/);
 assert.match(ui,/PREVIEW ONLY [\u2013\u2014-] no email sent, prospect created or record saved/);
});
