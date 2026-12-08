import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {initialPlan,checkPlan,GAME_ON_CAMPAIGN_ID,EXISTING_CAMPAIGN_ID} from "../../functions/campaign-directions.mjs";
import {campaignSendShare,campaignAttemptCap} from "../../workers/energy-with-mark-follow-up/src/campaign-send-authority.js";
import {parseCampaignOutreachPreview} from "../../workers/energy-with-mark-follow-up/src/campaign-outreach-preview.js";
const file=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const today=new Date("2026-11-09T04:30:00Z");
test("Every future campaign fails closed until its own owner-approved send scope is recorded",()=>{
 const plan=initialPlan(),game=plan.campaigns.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 assert.equal(campaignSendShare(plan,GAME_ON_CAMPAIGN_ID,"system:campaign-research-preparation",today),0);
 assert.equal(campaignSendShare(null,GAME_ON_CAMPAIGN_ID,"system:campaign-research-preparation",today),0);
 assert.equal(campaignSendShare(null,EXISTING_CAMPAIGN_ID,"system:owner-authorized-chatgpt",today),null);
 assert.equal(campaignSendShare(plan,EXISTING_CAMPAIGN_ID,"system:owner-authorized-chatgpt",today),100);
 game.sending="owner_approved_campaign_scope";game.status="active";game.send_share=50;
 game.outreach_authorisation={approved_at:"2026-11-09T00:00:00Z",expires_at:"2026-12-09T00:00:00Z"};
 plan.campaigns[0].send_share=50;
 assert.equal(checkPlan(plan),null);
 assert.equal(campaignSendShare(plan,GAME_ON_CAMPAIGN_ID,"system:campaign-research-preparation",today),50);
 assert.equal(campaignAttemptCap(20,50),10);
 assert.equal(campaignAttemptCap(20,0),0);
 assert.equal(campaignAttemptCap(20,null),null);
 assert.equal(campaignSendShare(plan,GAME_ON_CAMPAIGN_ID,"system:campaign-research-preparation",new Date("2026-12-10T04:30:00Z")),0);
});
test("Unapproved later-created campaigns cannot borrow Game On authority",()=>{
 const plan=initialPlan();
 const future={...plan.campaigns[1],id:"91431e31-1490-482f-948a-a2a600cc18de",name:"Bakery outreach",send_share:0,sending:"not_authorised"};
 plan.campaigns[1].research_share=25;future.research_share=25;plan.campaigns.push(future);
 assert.equal(checkPlan(plan),null);
 assert.equal(campaignSendShare(plan,future.id,"system:campaign-research-preparation",today),0);
 assert.equal(campaignSendShare(plan,GAME_ON_CAMPAIGN_ID,"system:campaign-research-preparation",today),0);
 assert.equal(campaignSendShare(plan,"cefb4b37-157d-46fb-9199-4ac78f3d63d9","system:campaign-research-preparation",today),0);
});
const id="52c1a813-f4c9-4b39-a166-5a898a12d029";
const contact={business:"Example Sporting Club",email:"info@example.org",role:"Manager",sector:"club",
 source_url:"https://example.org/contact",email_source_url:"https://example.org/contact",
 checked_at:"2026-11-09",why:"Sports club operates a community venue",
 contact_basis:"verified_business_relevance",contact_evidence:"Public business role",role_relevance:"Relevant official contact",
 source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,recipient_role_relevance_confirmed:true,
 public_evidence_type:"official_website",subject:"Energy efficiency for your club",
 body:"Hello, I saw your official sporting club website and wondered whether you would like to review the facility's energy use, solar and battery opportunities. I can help with a practical assessment and next steps."};
const msg={subject:"EWM CAMPAIGN OUTREACH PREVIEW V2 "+id,head_from:{mail_address:"mark.fitzpatrick@classaenergy.com.au"},
 to:[{mail_address:"mark@energywithmark.com.au"}]};
test("Shared V2 preview parser accepts owner-selected campaign IDs but never invents contact readiness",()=>{
 const p={schema:"ewm-campaign-qualified-preview-v2",batch_id:id,campaign_id:GAME_ON_CAMPAIGN_ID,
  instruction_revision:2,producer_checks_complete:true,contacts:[contact]};
 assert.equal(parseCampaignOutreachPreview(msg,JSON.stringify(p)).ok,false);
 assert.equal(parseCampaignOutreachPreview(msg,JSON.stringify(p)).reason,"gameon_requires_dedicated_v2");
 const generic={...p,campaign_id:"91431e31-1490-482f-948a-a2a600cc18de"};
 assert.equal(parseCampaignOutreachPreview(msg,JSON.stringify(generic)).ok,true);
 assert.equal(parseCampaignOutreachPreview(msg,JSON.stringify({...generic,producer_checks_complete:false})).ok,false);
 assert.equal(parseCampaignOutreachPreview({...msg,head_from:{mail_address:"unknown@example.org"}},JSON.stringify(generic)).ok,false);
 assert.equal(parseCampaignOutreachPreview(msg,JSON.stringify({...generic,contacts:Array(9).fill(contact)})).ok,false);
});
test("Today and the simple campaign page use one exact owner approval and readback",()=>{
 const todayFile=file("crm/today/daily-planner.mjs"),ui=file("crm/acquisition/campaigns.mjs");
 const queue=file("functions/api/crm/campaign-approval-queue.ts");
 assert.match(todayFile,/campaign-approval-queue\?summary=1/);
 assert.match(todayFile,/campaign:outreach-approval:/);
 assert.match(ui,/Approve campaign outreach/);
 assert.match(ui,/\/api\/crm\/campaign-autopilot/);
 assert.match(ui,/action:"approve_campaign"/);
 assert.match(ui,/confirm_autonomous_future_drafts:true/);
 assert.match(ui,/save\("authorize_outreach"/);
 assert.match(queue,/created_by='system:campaign-qualified-preview'/);
 assert.match(queue,/summary\?/);
 assert.match(queue,/EWM_CAMPAIGN_AUTO_LIMITS/);
});
test("The real sender protects current-cycle shares and never changes contact-ready checks",()=>{
 const sender=file("workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
 const autopilot=file("workers/energy-with-mark-follow-up/src/approved-campaign-drafts.js");
 const approval=file("functions/api/crm/campaign-autopilot.ts");
 assert.match(sender,/campaignSendShare\(/);
 assert.match(sender,/campaignAttemptCap\(/);
 assert.match(sender,/campaign_created_by/);
 assert.match(sender,/crmContactStillEligible/);
 assert.match(sender,/evaluateOutreachEligibility/);
 assert.match(autopilot,/campaignSendShare\(/);
 assert.match(approval,/sample\.body_sha256/);
 assert.match(approval,/confirmed_sent/);
 assert.doesNotMatch(file("workers/energy-with-mark-follow-up/src/campaign-send-authority.js"),/UPDATE|INSERT|DELETE/);
});
test("Storage schema and migration agree with pre-existing approved daily and cycle caps",()=>{
 const schema=file("functions/native-agent-schema.mjs");
 const migrationPath=new URL("../../migrations/0031_campaign_approval_limits.sql",import.meta.url);
 const migration=existsSync(migrationPath)?file("migrations/0031_campaign_approval_limits.sql"):null;
 assert.match(schema,/max_new_drafts BETWEEN 1 AND 120/);
 assert.match(schema,/max_daily_drafts BETWEEN 1 AND 20/);
 if(migration){assert.match(migration,/INSERT OR IGNORE INTO ewm_campaign_autopilot_v2/);
 assert.match(migration,/FROM ewm_campaign_autopilot/);}
});
 
test("The live migration history recognises 0030?0037 without enabling unreviewed SQL",async()=>{
 const {ALL_NAMES,LAST_APPROVED,inspectOrderedHistory}=await import("../../functions/production-migration-engine.mjs");
 assert.equal(LAST_APPROVED,29);
 assert.equal(ALL_NAMES.length,37);
 assert.equal(inspectOrderedHistory(ALL_NAMES.slice()).ready,true);
 assert.equal(inspectOrderedHistory(ALL_NAMES.slice()).completed,true);
 assert.equal(inspectOrderedHistory([...ALL_NAMES,"0038_unapproved.sql"]).ready,false);
});
test("V2 preview format works for a different future campaign ID without borrowing Game On authority",()=>{
 const p={schema:"ewm-campaign-qualified-preview-v2",batch_id:id,
  campaign_id:"91431e31-1490-482f-948a-a2a600cc18de",
  instruction_revision:3,producer_checks_complete:true,contacts:[contact]};
 assert.equal(parseCampaignOutreachPreview(msg,JSON.stringify(p)).ok,true);
});
