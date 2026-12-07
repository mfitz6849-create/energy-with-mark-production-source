import {EXISTING_PROSPECT_PROMPT} from "./legacy-prospect-task-brief.mjs";
import {campaignMessage,GAME_ON_MESSAGE_CAMPAIGN_ID} from "./campaign-message.mjs";
// Source of truth for owner campaign directions. Research planning does not confer
// send authority or alter the existing contact-ready policy, sender or campaign approvals.
export const EXISTING_CAMPAIGN_ID="e7c6c1f0-880e-4c62-8abe-cbe8b9a1d506";
export const GAME_ON_CAMPAIGN_ID="f6b74e38-48ae-472e-94ac-e4e8075f4102";
export const OFFICIAL_GAME_ON="https://www.dcceew.gov.au/energy/programs/sports-clubs-energy-climate-upgrades";
const UTC_DAY=86400000;
const shift=(s,n)=>new Date(Date.parse(s+"T12:00:00Z")+n*UTC_DAY).toISOString().slice(0,10);
const day=(now=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
export function workingReviewDay(expires){
 const start=shift(expires,-3);
 let date=start,weekday=new Date(date+"T12:00:00Z").getUTCDay();
 while(weekday===0||weekday===6){date=shift(date,-1);weekday=new Date(date+"T12:00:00Z").getUTCDay();}
 return date;
}
export function newCycle(start){
 return {starts:start,expires:shift(start,30),review_due:workingReviewDay(shift(start,30)),number:1};
}
export function initialPlan(){
 const begin="2026-11-09";
 return {schema:"ewm-owner-campaign-direction-v1",revision:1,updated_at:"2026-11-09",
  research_task_id:"6add9fd50e908191bcd257700e340255",task_synced_revision:0,
  global_rules:{
   prospect_contact_ready_policy:"UNCHANGED: functions/acquisition-policy.mjs and the saved owner decisions are authoritative",
   legacy_handoffs:"ewm-chatgpt-qualified-outreach-v1 remains valid",
   sender_cap:"20-attempt daily warm-up limit resets at midnight Australia/Melbourne; account allowance and sending health still govern any increase",
   sending:"No new campaign sending approved by creating or editing a research direction",
   research:"External ChatGPT scheduled task researches and checks evidence; Cloudflare only ingests small verified packets"
  },
  campaigns:[
   {id:EXISTING_CAMPAIGN_ID,name:"General business outreach",mode:"existing",status:"active",
    description:"Existing ChatGPT qualified-outreach campaign. All other legacy campaigns, approvals, submitted/held/sent records and actual provider state remain unchanged; see Advanced for their status.",
    audience:"Australian businesses in all states and territories",research_share:50,send_share:100,
    sending:"existing_authorisation_only",cycle:{...newCycle(begin),transition:"existing sender authorisation unchanged"},
    instructions:"Continue prior eligible, personalised B2B research and handoffs. Do not weaken or add contact-ready evidence checks.",
    references:[],existing:true},
   {id:GAME_ON_CAMPAIGN_ID,name:"Game On — Round 2 preparation",mode:"ai",status:"research",
    description:"Early preparation for Game On: Teaming Up for Climate Action Round 2 expected early 2027.",
    audience:"Australian community sporting clubs and sports facility decision-makers; council and property-owner approval stakeholders",
    research_share:50,send_share:0,sending:"not_authorised",cycle:newCycle(begin),
    instructions:"Prioritise sporting clubs with genuine energy upgrade needs; research ownership, lease, committee, council approvals and lawful public business contacts. Reuse evidenced Round 1 lessons about signed agreements and approval lead times. Identify council/landowner approval pathways early. ONLY after a club expresses interest or requests project help, use the owner's Round 1 application-readiness checklist: signed supplier scope where required for design work, project costs/quotations, landowner authority on any required government template, sporting affiliation evidence, bills, site/equipment photos and community benefit. These are application-development items, NEVER new prospect contact-ready requirements. Produce researched and personalised UNsent material. Do not assume eligibility, Round 2 opening, grant award, agreement or authority to send. Final guidance must be checked on GrantConnect when available. A prospective customer who expresses interest should be linked to Customers without duplicate people records.",
    owner_experience:"Round 1 produced signed agreements. Securing committee/property owner/council approvals can take weeks; begin now.",
    grant:{source:OFFICIAL_GAME_ON,checked_on:"2026-11-09",last_official_update:"2026-11-04",
     status:"Round 2 expected early 2027; exact date and final eligibility NOT confirmed",
     round1:"Opened 1 July 2026 and closed early 13 July 2026",
     award_claims_prohibited:true},
    milestones:[{period:"Week 1",goal:"Recover existing Round 1 experience; identify clubs, ownership and decision makers"},
     {period:"Week 2",goal:"Prioritise relevant sports facilities and identify required council/property-owner approvals"},
     {period:"Week 3",goal:"Prepare tailored unsent introductions, energy review and project readiness briefs"},
     {period:"Week 4",goal:"Review researched contacts, response readiness and approvals outstanding; propose next 30 days"}],
    reference_files:["Class A Energy Solutions - Game On Funding Program.pdf","Class A Energy Solutions - Game On Funding Round.pdf",
     "Game on Teaming up for climate action  Round 1 - Grant Opportunity Guidelines - version 2 (1).pdf"],
    references:[OFFICIAL_GAME_ON,"https://www.communitygrants.gov.au/news/game"],existing:false}
  ]};
}
export function checkPlan(plan){
 if(!plan||plan.schema!=="ewm-owner-campaign-direction-v1"||!Array.isArray(plan.campaigns)||
  plan.campaigns.length<1||plan.campaigns.length>10)return "Invalid campaign directions";
 if(plan.campaigns.some(c=>typeof c.id!=="string"||c.id.length>90||!["active","research","paused","finished"].includes(c.status)||
  !Number.isInteger(c.research_share)||c.research_share<0||c.research_share>100||
  !Number.isInteger(c.send_share)||c.send_share<0||c.send_share>100||
  !c.cycle||!/^20\d\d-\d\d-\d\d$/.test(c.cycle.starts||"")||
  c.cycle.expires!==shift(c.cycle.starts,30)||
  (c.next_cycle&&(c.next_cycle.starts!==c.cycle.expires||
    c.next_cycle.expires!==shift(c.next_cycle.starts,30)))))return "Invalid campaign duration, allocation or status";
 const active=plan.campaigns.filter(c=>["active","research"].includes(c.status));
 if(active.reduce((n,c)=>n+c.research_share,0)!==100)return "Active research allocation must total 100%";
 if(plan.campaigns.some(c=>!["existing_authorisation_only","owner_approved_campaign_scope"].includes(c.sending)&&c.send_share!==0))return "Unapproved campaigns cannot reserve send slots";
 if(active.reduce((n,c)=>n+c.send_share,0)>100)return "Send allocation cannot exceed 100%";
 return null;
}
// Use the next approved cycle once its start date arrives, without needing
// a nightly D1 scan or overwriting the current owner record.
export function effectiveCycle(c,onDay){
 return c?.next_cycle&&onDay>=c.next_cycle.starts?c.next_cycle:c.cycle;
}
export function renewalCycle(c){return c.next_cycle||c.cycle;}
export function renewalDue(c,onDay){
 if(!["active","research"].includes(c.status)||!renewalCycle(c)?.review_due)return false;
 return onDay>=renewalCycle(c).review_due;
}
export const localDay=day;
export function taskBrief(plan){
 const campaigns=plan.campaigns.filter(c=>["active","research"].includes(c.status));
 return [
 EXISTING_PROSPECT_PROMPT,
 "----- AUTHORITATIVE CAMPAIGN DIRECTION APPENDIX (9 NOVEMBER 2026) -----",
 "ENERGY WITH MARK — NATIONAL PROSPECT INTELLIGENCE — CAMPAIGN DIRECTION",
 "Direction schema: "+plan.schema+"; version "+plan.revision+". Use EXISTING hourly scheduled task "+plan.research_task_id+" only.",
 "Keep ALL existing prospect contact-ready evidence requirements, validation, suppression and unsubscribe policy EXACTLY unchanged. Do not add new evidence requirements or loosen legal checks.",
 "Never stop, cancel, rewrite or resend work already in the CRM. Do not count internal handoffs as customer emails sent.",
  "Campaign-specific saved email instructions below are authoritative for that campaign and override generic B2B email wording above. Do not use the generic business-email format for Game On.",
 "Campaign research allocation is across a rolling week, not necessarily each hour.",
  ...campaigns.flatMap(c=>{
   const lines=["CAMPAIGN: "+c.name,"ID: "+c.id,
    "Status: "+c.status+"; planning: "+(c.mode==="ai"?"AI DESIGN and optimise a researched plan within the owner's objective and approved evidence":c.mode==="manual"?"Owner-directed plan; implement and improve the owner's exact direction":"Preserve existing owner-approved generic approach")+"; research allocation: "+c.research_share+"%; sending allocation: "+c.send_share+"%; authority: "+c.sending,
    "Current cycle: "+c.cycle.starts+" through "+c.cycle.expires+" (exclusive).",
    ...(c.next_cycle?["Next approved 30-day cycle: "+c.next_cycle.starts+" through "+c.next_cycle.expires+" (exclusive); preserve current work until transition."]:[]),
    "Audience: "+c.audience,"Direction: "+c.instructions,
    ...(Array.isArray(c.reference_files)?["Owner's historical preparation references (Round 1 ONLY; do not present as Round 2 rules): "+c.reference_files.join("; ")]:[])];
   if(c.id===GAME_ON_MESSAGE_CAMPAIGN_ID){
    const message=campaignMessage(c);
    if(message)lines.push(
     "GAME ON FIRST-CONTACT EMAIL — use this current CRM-saved template for every new Game On first-contact draft; do not omit or materially weaken any required section.",
     "Subject template: "+message.subject,
     "Body template:\n"+message.body,
     "Use only verified, relevant club facts. If no suitable source-verified club fact is available, hold the copy for research; this is a copy-completeness hold and does not change contact-ready evidence rules.",
     "Game On standard first-contact wording: Round 1 grants were $25,000 to $100,000; Round 2 is expected in early 2027 but its final amounts, criteria and dates remain unconfirmed. Explain plainly that Round 1 closed early due to high demand; when funding was oversubscribed, eligible applications were considered in order of receipt, so readiness matters but early submission does not guarantee funding. Retain the source-backed club-specific opening and personalised {{club_name}} facilities question; never invent site control.",
     "The CRM renders one approved signature and one recipient-specific unsubscribe link after the body. Do not add either manually or create a second call to action."
    );
   }
   return lines;
  }),
 "Continue the current verified V1 Gmail-to-Lark handoff for existing approved generic outreach.",
  "This existing research task never sends external email or changes CRM approval. The live sender may use only the exact current CRM campaign approval and allocation; do not infer, grant or alter either.",
 "For Game On, include useful early research on clubs and property-owner/council approvals even if there is not yet a send-ready business email. Such research-only records MUST NEVER be called contact-ready and never become outgoing mail.",
 "Game On research-only private handoff (only after the Worker receiver is verified live): send from the EXISTING connected Class A Gmail account to mark@energywithmark.com.au; subject: EWM CAMPAIGN RESEARCH V2 <new UUIDv4>. The body must be raw JSON with schema=ewm-campaign-research-v2, batch_id=<matching UUID>, campaign_id=f6b74e38-48ae-472e-94ac-e4e8075f4102, instruction_revision=<this campaign plan revision>, producer_checks_complete=true, research=[1 to 8 records]. Each research record requires business (name), source_url (official https page), checked_at (YYYY-MM-DD Melbourne date), why (verified relevant fact) and next_step (approval or research action). Keep body <=24000 bytes, no invented facts, no personal emails unless lawfully sourced and no contact-readiness claim.",
 "The V2 research packet is separate from EWM QUALIFIED OUTREACH V1 and can NEVER grant send authority. Its CRM R2 receipt must be checked before declaring intake success.",
 "For ALL newly created campaigns (not only Game On), the V2 RESEARCH-ONLY handoff uses the same packet fields, but use the exact campaign ID given above for that campaign, and the latest approved plan revision. No newly created campaign inherits generic V1 email-sending permission.",
 "For AI-designed campaigns, research the best target segments and draft a concise strategy, then optimise future weekly effort against verified contact, response and opportunity results. For owner-directed campaigns, implement the owner's scope precisely and recommend improvements without silently changing it.",
 "AUTOMATIC OUTREACH APPROVAL HANDOFF FOR EVERY NEW CAMPAIGN: After the current approved research share has produced 1–8 fully checked contact-ready businesses, prepare complete PERSONAL, UNSENT introductory emails for owner review. The existing V1 validateCompletedOutreach and validateProspect evidence requirements remain EXACTLY authoritative. Do not add extra contact-ready prerequisites or treat research-only businesses as eligible to email.",
 "Send ONE internal Gmail handoff from the connected Class A account to mark@energywithmark.com.au. Subject: EWM CAMPAIGN OUTREACH PREVIEW V2 <new UUIDv4>. Plain raw JSON body only, <=24000 bytes, with schema=ewm-campaign-qualified-preview-v2, batch_id=<UUID matching subject>, campaign_id=<EXACT newly created campaign ID above>, instruction_revision=<latest approved campaign revision>, producer_checks_complete=true, contacts=[1 to 8 complete records]. Never put generic V1 leads into a new campaign's packet.",
 "Each V2 preview contact preserves EXACTLY the existing V1 qualified-outreach fields: business, contact_name (if known), email, role, website (if known), sector, state, source_url, email_source_url, checked_at, why, contact_basis, contact_evidence, role_relevance, source_verified_by_chatgpt=true, no_solicitation_statement_checked=true, recipient_role_relevance_confirmed=true, public_evidence_type (official_website, first_party_contact_page or express_consent_record), subject, and complete body of at least 24 words. No invented personalisation, eligibility or contact address.",
 "OPTIONAL (not a new contact-ready condition) for later automated PERSONALISATION only: why_fact (one SHORT verifiable fact about what the business genuinely does, not a grant prediction), why_source_url (matching exact business or address source), why_checked_on (Melbourne YYYY-MM-DD). Missing optional why_fact does not change contact-ready eligibility; it may leave unattended template generation held until source-backed copy can be prepared.",
 "The V2 preview is INTERNAL ONLY. The live CRM imports HELD drafts, NEVER owner-release receipts or outbound mail during import. Today shows Approve prepared outreach only once complete eligible sample emails are stored. The owner reviews exact full email bodies, audience, sector, sending share and 30-day limits, then approves ONCE. Until the exact campaign-specific D1 approval AND matching R2 sending share both exist, the sender fails closed for new campaigns. Existing V1 generic outreach continues unchanged.",
 "For cross-industry new campaigns, the established approval policy still covers ONE evidenced industry sector per authorisation. Do not mix sectors inside initial approval samples; prepare separately scoped campaign directions where appropriate. Never loosen the owner-approved sector boundary.",
  "Do not send external email from this research task. For Game On, preserve the current campaign-specific authority, limits, sender controls and share recorded in CRM; generic campaign permission cannot be reused.",
 "When the receiving system confirms V2 campaign-aware handoffs, include campaign_id, instruction_revision, unique batch_id, source checks and existing V1 contact evidence fields. Do not silently route Game On records into the generic sending campaign.",
 "Produce at most 8 finished contacts per batch. No repeated bulk research history dumps or Cloudflare sector scans.",
 "At each run, prioritise genuine new source checks, research quality, useful unsent preparation, overdue approval evidence and receipt reconciliation; report zero when no new verified records exist.",
 "Keep private internal transfer channel unchanged. Use only existing configured mailbox/allowed apps.",
 "If a campaign expires without a new approved cycle, stop NEW campaign research and outreach, but never abandon customer enquiries or existing customer follow-ups."
 ].join("\n");
}
