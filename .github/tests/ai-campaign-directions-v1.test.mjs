import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initialPlan,checkPlan,newCycle,renewalDue,effectiveCycle,checkPlan as verifyPlan,workingReviewDay,taskBrief,EXISTING_CAMPAIGN_ID,GAME_ON_CAMPAIGN_ID} from "../../functions/campaign-directions.mjs";
import {warmupSendLimit} from "../../functions/outreach-warmup-policy.mjs";
import {parseResearchPacket,processCampaignResearchMessages} from "../../workers/energy-with-mark-follow-up/src/campaign-research-handoff.js";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const now=new Date("2026-11-09T01:00:00Z");
test("Game On is prepared as second 30-day campaign with exact 50/50 research and zero unapproved sends",()=>{
 const plan=initialPlan();
 assert.equal(checkPlan(plan),null);
 assert.equal(plan.campaigns.length,2);
 assert.equal(plan.campaigns[0].id,EXISTING_CAMPAIGN_ID);
 assert.equal(plan.campaigns[1].id,GAME_ON_CAMPAIGN_ID);
 assert.deepEqual(plan.campaigns.map(x=>x.research_share),[50,50]);
 assert.deepEqual(plan.campaigns.map(x=>x.send_share),[100,0]);
 assert.deepEqual(plan.campaigns.map(x=>x.cycle.expires),["2026-12-09","2026-12-09"]);
 assert.equal(plan.campaigns[1].status,"research");
 assert.equal(plan.campaigns[1].sending,"not_authorised");
 assert.match(plan.campaigns[1].instructions,/council\/landowner approval pathways/);
 assert.match(plan.campaigns[1].grant.status,/NOT confirmed/);
 assert.match(taskBrief(plan),/contact-ready evidence requirements.*EXACTLY unchanged/);
});
test("Campaign review appears by the preceding working day, at least two days before the end",()=>{
 assert.equal(workingReviewDay("2026-12-09"),"2026-12-04");
 assert.equal(workingReviewDay("2026-12-07"),"2026-12-04");
 assert.equal(newCycle("2026-11-09").expires,"2026-12-09");
 const c=initialPlan().campaigns[1];
 assert.equal(renewalDue(c,"2026-12-03"),false);
 assert.equal(renewalDue(c,"2026-12-04"),true);
 assert.equal(renewalDue(c,"2026-12-10"),true,"overdue renewal must not disappear");
});
test("New unapproved sending share is blocked, even when the research allocation totals 100",()=>{
 const p=initialPlan();
 p.campaigns[1].send_share=50;
 assert.match(checkPlan(p),/Unapproved campaigns/);
 p.campaigns[1].send_share=0;
 p.campaigns[0].research_share=100;
 assert.match(checkPlan(p),/total 100/);
});
test("Warm-up stays at 20 until THIS mailbox has verified allowance and fresh provider-health evidence",()=>{
 assert.equal(warmupSendLimit().cap,20);
 assert.equal(warmupSendLimit({verified_external_recipients_per_day:200,approved_stage:6}).cap,20);
 assert.equal(warmupSendLimit({verified_external_recipients_per_day:200,
  account_limit_verified_at:"2026-11-09T00:00:00Z",deliverability_verified_at:"2026-11-09T00:00:00Z",
  provider_health:"verified_healthy",approved_stage:6},now).cap,150);
 assert.equal(warmupSendLimit({verified_external_recipients_per_day:100,
  account_limit_verified_at:"2026-11-09T00:00:00Z",deliverability_verified_at:"2026-11-09T00:00:00Z",
  provider_health:"verified_healthy",approved_stage:6},now).cap,80);
});
const bid="5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b";
const packet={schema:"ewm-campaign-research-v2",batch_id:bid,campaign_id:GAME_ON_CAMPAIGN_ID,
 instruction_revision:1,producer_checks_complete:true,
 research:[{business:"Example Sporting Club",source_url:"https://example.org/contact",checked_at:"2026-11-09",
  why:"Community sporting club facility with a property-owner approval requirement",next_step:"Check the facility owner and council approvals."}]};
const message={message_id:"lark-private-msg-1",subject:"EWM CAMPAIGN RESEARCH V2 "+bid,
 head_from:{mail_address:"mark.fitzpatrick@classaenergy.com.au"},
 to:[{mail_address:"mark@energywithmark.com.au"}]};
test("Campaign V2 private handoffs require sender, recipient, exact campaign identity and source facts",()=>{
 assert.equal(parseResearchPacket(message,JSON.stringify(packet)).ok,true);
 assert.equal(parseResearchPacket({...message,head_from:{mail_address:"attacker@example.org"}},JSON.stringify(packet)).ok,false);
 assert.equal(parseResearchPacket(message,JSON.stringify({...packet,campaign_id:"wrong"})).ok,true,
  "Packet format alone cannot decide campaign allocation; receiver checks the saved owner plan.");
 assert.equal(parseResearchPacket(message,JSON.stringify({...packet,producer_checks_complete:false})).ok,false);
});
test("Game On research handoff is privately saved once with receipt, not published or sent",async()=>{
 const saved=new Map(),bucket={
  get:async key=>saved.has(key)?{json:async()=>JSON.parse(saved.get(key))}:null,
  head:async key=>saved.has(key)?{etag:"existing"}:null,
  put:async(key,value)=>{saved.set(key,String(value));return{etag:"new"}}
 };
 const env={EWM_MEDIA:bucket};
 const once=await processCampaignResearchMessages(env,[message],()=>JSON.stringify(packet),now);
 assert.equal(once.accepted,1);
 assert.equal(once.external_emails_sent,0);
 assert.equal(saved.size,2);
 const twice=await processCampaignResearchMessages(env,[message],()=>JSON.stringify(packet),now);
 assert.equal(twice.duplicate,1);
 assert.equal(saved.size,2);
 const research=JSON.parse([...saved.entries()].find(([k])=>k.includes("/research/"))[1]);
 assert.equal(research.status,"research_only_unapproved_for_sending");
 const receipt=JSON.parse([...saved.entries()].find(([k])=>k.includes("/receipts/"))[1]);
 assert.equal(receipt.external_emails_sent,0);
 assert.equal(receipt.contact_permission_changed,false);
});
test("Existing V1 receiving and contact-ready eligibility are untouched",()=>{
 const receiver=read("workers/energy-with-mark-follow-up/src/chatgpt-qualified-handoff.js");
 const sender=read("workers/energy-with-mark-follow-up/src/acquisition-outreach.js");
 const v2=read("workers/energy-with-mark-follow-up/src/campaign-research-handoff.js");
 assert.match(receiver,/ewm-chatgpt-qualified-outreach-v1/);
 assert.match(receiver,/validateProspect\(/);
 assert.match(receiver,/validateCompletedOutreach/);
 assert.match(receiver,/const CAMPAIGN="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506"/);
 assert.match(sender,/evaluateOutreachEligibility/);
 assert.match(sender,/crmContactStillEligible/);
 assert.match(sender,/warmupSendLimit/);
 assert.doesNotMatch(v2,/acquisition_outreach_drafts|INSERT INTO|marketing_consent=1|sendProspect/);
 const index=read("workers/energy-with-mark-follow-up/src/index.js");
 assert.match(index,/processCampaignResearchMessages/);
 assert.match(index,/processChatGptOutreachMessages/);
});
test("One live owner page retains all original advanced controls with simple Today layout",()=>{
 const page=read("crm/acquisition/index.html");
 const advanced=read("crm/acquisition/advanced/index.html");
 const client=read("crm/acquisition/campaigns.mjs");
 const today=read("crm/today/daily-planner.mjs");
 assert.match(page,/crm\/owner-simple\.css/);
 assert.match(page,/Start a campaign/);
 assert.match(page,/Let AI design and optimise it/);
 assert.match(page,/I'll provide the campaign direction/);
 assert.match(page,/id="allocation-form"/);
 assert.match(page,/id="campaign-task-instructions"/);
 assert.match(advanced,/owner-outreach-decisions/);
 assert.match(advanced,/id="owner-outreach-refresh"/);
 assert.match(client,/api\/crm\/campaign-review\?campaign_id=/);
 assert.match(today,/campaign:renewal:/);
 assert.match(today,/campaign:task-directions:/);
});
test("Campaign changes are owner protected, only R2 writes and no new mail authorisations",()=>{
 const api=read("functions/api/crm/campaign-directions.ts");
 assert.match(api,/requireOwner/);
 assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/env\.EWM_MEDIA\.put/);
 assert.match(api,/expected_revision/);
 assert.match(api,/confirm_task_updated/);
 assert.doesNotMatch(api,/UPDATE acquisition_campaigns|INSERT INTO acquisition_prospects|sendEmail\(|sendSms\(/);
 assert.match(api,/validateGameOnMessage/);
});

test("Approving next 30 days preserves the current campaign, then uses the new cycle on its start day",async()=>{
 const p=initialPlan(),c=p.campaigns[1];
 c.next_cycle={...newCycle(c.cycle.expires),number:2};
 assert.equal(verifyPlan(p),null);
 assert.equal(effectiveCycle(c,"2026-12-08").starts,"2026-11-09");
 assert.equal(effectiveCycle(c,"2026-12-09").starts,"2026-12-09");
 assert.equal(effectiveCycle(c,"2027-01-07").expires,"2027-01-08");
 assert.equal(renewalDue(c,"2026-12-05"),false,"Once renewed, do not ask again in the current cycle.");
 assert.equal(renewalDue(c,"2027-01-05"),true);
 assert.ok(taskBrief(p).includes("Next approved 30-day cycle:"));
 c.next_cycle.starts="2026-12-08";
 assert.match(verifyPlan(p),/Invalid campaign duration/,"Overlapping cycles must be refused");
});
test("Campaign instructions retain the full legacy evidence policy for AI and manual new campaigns",()=>{
 const text=taskBrief(initialPlan());
 assert.match(text,/MANDATORY HANDOFF EVERY PRODUCTIVE RUN/);
 assert.match(text,/UPSTREAM CHECKS — FINISH HERE/);
 assert.match(text,/contact-ready evidence requirements/);
 assert.match(text,/For ALL newly created campaigns/);
 assert.match(text,/AI DESIGN and optimise/);
 assert.match(text,/Game On[\s\S]*research allocation/);
});
test("The existing research task receives the current saved Game On first-contact format",()=>{
 const plan=initialPlan();
 const text=taskBrief(plan);
 assert.match(text,/Campaign-specific saved email instructions below are authoritative/);
 assert.match(text,/Subject template: Game On funding – getting \{\{club_name\}\} ready for Round 2/);
 assert.match(text,/Australian Government funding program helping eligible sporting clubs improve their facilities through upgrades such as solar, batteries and energy-efficient equipment/);
 assert.match(text,/Round 2 is expected to open in early 2027/);
 assert.match(text,/If no suitable source-verified club fact is available, hold the copy/);
 assert.match(text,/The CRM renders one approved signature and one recipient-specific unsubscribe link/);
 assert.doesNotMatch(text,/Game On has no sending approval|Game On research-only with 0% send/);
});
test("Worker uses approved next cycle rather than prematurely stopping valid research",()=>{
 const worker=read("workers/energy-with-mark-follow-up/src/campaign-research-handoff.js");
 assert.match(worker,/effectiveCycle\(c,today\)/);
});

test("Round 1 application-readiness evidence stays separate from prospect contact-ready eligibility",()=>{
 const c=initialPlan().campaigns.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 assert.match(c.instructions,/ONLY after a club expresses interest/);
 assert.match(c.instructions,/NEVER new prospect contact-ready requirements/);
 assert.ok(c.reference_files.includes("Class A Energy Solutions - Game On Funding Program.pdf"));
 assert.match(taskBrief(initialPlan()),/Round 1 ONLY/);
});
test("Owner can inspect private Game On research without a Cloudflare D1 full-table read",()=>{
 const api=read("functions/api/crm/campaign-research.ts");
 const client=read("crm/acquisition/campaigns.mjs");
 assert.match(api,/requireOwner/);
 assert.match(api,/limit:200/);
 assert.match(api,/slice\(0,6\)/);
 assert.match(api,/research_only_unapproved_for_sending/);
 assert.doesNotMatch(api,/env.DB|SELECT |INSERT INTO|UPDATE acquisition_/);
 assert.match(client,/api\/crm\/campaign-research\?campaign_id=/);
});
