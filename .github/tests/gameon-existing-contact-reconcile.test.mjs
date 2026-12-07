import test from "node:test";
import assert from "node:assert/strict";
import {initialPlan,GAME_ON_CAMPAIGN_ID} from "../../functions/campaign-directions.mjs";
import {GAME_ON_DEFAULT_MESSAGE} from "../../functions/campaign-message.mjs";
import {importOwnerDirectGameOnPreview} from "../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
import {approvedRelease} from "../../workers/energy-with-mark-follow-up/src/manual-webmail-outreach.js";
const NOW=new Date("2026-11-18T02:30:00Z");
const APPROVED="2026-11-09T00:00:00Z",EXPIRES="2026-12-09T00:00:00Z";
function sample(){
 return {schema:"ewm-gameon-qualified-preview-v2",batch_id:"39d1ea56-50bc-4f17-8a33-950fbd21da92",
 campaign_id:GAME_ON_CAMPAIGN_ID,instruction_revision:13,producer_checks_complete:true,contacts:[{
  business:"Existing Example Football Club",contact_name:"",email:"treasurer@exampleclub.org.au",
  role:"Club Treasurer",sector:"club",state:"VIC",website:"https://exampleclub.org.au/",
  source_url:"https://exampleclub.org.au/contact",email_source_url:"https://exampleclub.org.au/contact",
  checked_at:"2026-11-18",why:"The club lists its junior football program and community sports facilities.",
  contact_basis:"verified_business_relevance",contact_evidence:"Official club site lists the treasurer address for relevant club enquiries.",
  role_relevance:"The treasurer handles relevant club expenditure and can refer a facilities review.",
  source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,
  recipient_role_relevance_confirmed:true,public_evidence_type:"official_website",
  subject:"Game On funding – getting Existing Example Football Club ready for Round 2",
  body:"Hi there, your club runs a junior football program. A free energy review could help your committee prepare for future facility upgrades without assuming you qualify for funding. Would an initial review be useful?"
 }]};
}
function established(email="secretary@exampleclub.org.au"){
 return {id:"4c0ab0bf-27a1-437e-b0e3-e0150a2d3e49",organization_name:"Existing Example Football Club",
  campaign_id:GAME_ON_CAMPAIGN_ID,sector:"club",status:"researched",contact_suppressed:0,
  contact_email:email,contact_role:email?"Club Secretary":null,
  contact_name:null,state:"VIC",source_type:"public_business_source",
  source_url:"https://exampleclub.org.au/contact",source_checked_at:"2026-11-15T00:00:00.000Z",
  verified_facts:"The club operates junior and community football programs.",
  contact_basis:email?"verified_business_relevance":"none",
  contact_evidence:email?"The official club site publishes its secretary address.":"",
  contact_address_source_url:email?"https://exampleclub.org.au/contact":null,
  contact_expectation_evidence:email?"The club secretary can refer relevant energy planning enquiries.":null,
  contact_basis_checked_at:email?"2026-11-16T00:00:00.000Z":null,
  website_url:"https://exampleclub.org.au/"};
}
function setup({existing=established(),block=false,policyActive=true,changed=1,ownerReview=true}={}){
 const plan=initialPlan();plan.revision=14;plan.campaigns[0].send_share=50;
 const campaign=plan.campaigns.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 campaign.status="active";campaign.sending="owner_approved_campaign_scope";campaign.send_share=50;
 campaign.email_message={...GAME_ON_DEFAULT_MESSAGE};
 campaign.outreach_authorisation={approved_at:APPROVED,expires_at:EXPIRES};
 const autopilot={campaign_id:GAME_ON_CAMPAIGN_ID,status:policyActive?"active":"paused",sector:"club",
  source_restriction:"public_business_source",template_version:"ewm-five-questions-v1",
  objective:"Early energy review for Australian community sporting clubs",
  cta_url:"https://energywithmark.com.au/",approved_at:APPROVED,expires_at:EXPIRES,
  max_new_drafts:120,max_daily_drafts:20};
 const live={id:GAME_ON_CAMPAIGN_ID,status:"active",channel:"email",objective:autopilot.objective,
  cta_url:autopilot.cta_url,created_by:"system:campaign-research-preparation"};
 const updates=[],written=[];
 const db={
  prepare(sql){
   return {sql,args:[],bind(...args){this.args=args;return this;},
    async first(){
     if(sql.includes("FROM ewm_campaign_autopilot"))return autopilot;
     if(sql.includes("FROM acquisition_campaigns WHERE id="))return live;
     if(sql.includes("FROM acquisition_prospects WHERE lower(contact_email)=? OR"))return existing;
     if(sql.includes("event_type='permission_reviewed'"))return ownerReview?{reviewed:1}:null;
     if(sql.includes("SELECT 1 FROM acquisition_outreach_drafts WHERE prospect_id="))return block?{id:"draft"}:null;
     if(sql.includes("SELECT COUNT(*) AS n FROM acquisition_events"))return {n:0};
     if(sql.includes("SELECT COUNT(*) AS total,"))return {total:0,today:0};
     return null;
    },
    async run(){updates.push(this);return {success:true,meta:{changes:changed}};}
   };
  },
  async batch(stmts){written.push(...stmts);return stmts.map(()=>({success:true,meta:{changes:1}}));}
 };
 return {env:{DB:db,EWM_MEDIA:{async get(){return {async json(){return plan;}}}}},updates,written,autopilot,live};
}
test("Reuses an existing verified secretary address rather than importing a second treasurer",async()=>{
 const {env,updates,written,autopilot,live}=setup();
 const r=await importOwnerDirectGameOnPreview(env,sample(),NOW);
 assert.equal(r.auto_qualified,1);
 assert.equal(r.external_emails_sent,0);
 assert.equal(updates.length,1);
 assert.match(updates[0].sql,/SET status='qualified'/);
 assert.equal(updates[0].args[2],"secretary@exampleclub.org.au");
 assert.ok(!written.some(s=>s.sql.includes("INSERT OR IGNORE INTO acquisition_prospects")));
 const d=written.find(s=>s.sql.includes("INSERT OR IGNORE INTO acquisition_outreach_drafts"));
 const e=written.find(s=>s.sql.includes("'draft_prepared'"));
 assert.equal(d.args[1],established().id);
 assert.equal(d.args[6],"review_ready");
 const snap=JSON.parse(d.args[5]);assert.equal(snap.reused_existing_prospect,true);
 assert.equal(snap.preserved_existing_contact_email,true);
 assert.equal(JSON.parse(e.args[4]).body_sha256,d.args[7]);
 const releaseRow={release_event_type:"draft_prepared",release_json:e.args[4],
  eligibility_snapshot_json:d.args[5],body_sha256:d.args[7],
  release_created_by:"system:campaign-autopilot",created_by:"system:campaign-autopilot",
  policy_status:"active",policy_expires_at:autopilot.expires_at,
  policy_approved_at:autopilot.approved_at,policy_template_version:autopilot.template_version,
  policy_sector:"club",policy_source_restriction:"public_business_source",
  policy_objective:autopilot.objective,policy_cta_url:autopilot.cta_url,
  sector:"club",source_type:"public_business_source",contact_suppressed:0,
  campaign_id:GAME_ON_CAMPAIGN_ID,campaign_objective:live.objective,cta_url:live.cta_url};
 assert.equal(approvedRelease(releaseRow,NOW),true);
});
test("Completes the original blank-address organisation using existing verified handoff",async()=>{
 const {env,updates,written}=setup({existing:established(null)});
 const r=await importOwnerDirectGameOnPreview(env,sample(),NOW);
 assert.equal(r.auto_qualified,1);
 assert.equal(updates.length,1);
 assert.match(updates[0].sql,/contact_email=\?/);
 assert.equal(updates[0].args[1],"treasurer@exampleclub.org.au");
 const d=written.find(s=>s.sql.includes("INSERT OR IGNORE INTO acquisition_outreach_drafts"));
 assert.equal(d.args[1],established().id);
 assert.equal(JSON.parse(d.args[5]).preserved_existing_contact_email,false);
 assert.equal(r.external_emails_sent,0);
});
test("Existing prior outreach prevents another draft",async()=>{
 const {env,updates,written}=setup({block:true});
 const r=await importOwnerDirectGameOnPreview(env,sample(),NOW);
 assert.equal(r.auto_qualified,0);assert.equal(r.duplicates,1);
 assert.equal(updates.length,0);assert.equal(written.length,0);
});
test("No active approved policy leaves original contact unmodified",async()=>{
 const {env,updates,written}=setup({policyActive:false});
 const r=await importOwnerDirectGameOnPreview(env,sample(),NOW);
 assert.equal(r.auto_qualified,0);assert.equal(updates.length,0);
 assert.equal(written.length,0);
});
test("Concurrent contact edit prevents a new duplicate draft",async()=>{
 const {env,updates,written}=setup({changed:0});
 const r=await importOwnerDirectGameOnPreview(env,sample(),NOW);
 assert.equal(r.auto_qualified,0);assert.equal(updates.length,1);
 assert.equal(written.length,0);
});

test("Promotes exactly reviewed unassigned club using current policy and original CRM ID",async()=>{
 const original={...established("president@exampleclub.org.au"),
  campaign_id:null,contact_role:"President",contact_basis:"verified_business_relevance",
  contact_evidence:"Owner case-specific conspicuous-publication review. Original contact research: RESEARCH ONLY — NOT CONSENT.",
  contact_address_source_url:"https://exampleclub.org.au/contact"};
 const packet=sample();
 packet.instruction_revision=14;
 const x=packet.contacts[0];
 x.email="president@exampleclub.org.au";x.role="President";x.contact_name="Jules";
 x.email_source_url="https://exampleclub.org.au/contact";
 const {env,updates,written}=setup({existing:original});
 const r=await importOwnerDirectGameOnPreview(env,packet,NOW);
 assert.equal(r.auto_qualified,1);
 assert.equal(r.external_emails_sent,0);
 assert.equal(updates.length,1);
 assert.match(updates[0].sql,/SET campaign_id=\?,status='qualified'/);
 assert.doesNotMatch(updates[0].sql,/SET contact_name|contact_evidence=\?/);
 assert.match(updates[0].sql,/AND EXISTS\(SELECT 1 FROM acquisition_events ev/);
 assert.equal(updates[0].args[1],original.id);
 assert.equal(updates[0].args[2],"president@exampleclub.org.au");
 const draft=written.find(x=>x.sql.includes("INTO acquisition_outreach_drafts"));
 assert.equal(draft.args[1],original.id);
 assert.equal(draft.args[6],"review_ready");
 assert.equal(JSON.parse(draft.args[5]).original_case_specific_permission_review,true);
 assert.ok(!written.some(x=>x.sql.includes("INTO acquisition_prospects")));
});
test("Unassigned club without saved individual permission review cannot become send-ready",async()=>{
 const existing={...established("president@exampleclub.org.au"),campaign_id:null,
  contact_role:"President",contact_evidence:"Owner case-specific conspicuous-publication review",
  contact_address_source_url:"https://exampleclub.org.au/contact"};
 const packet=sample();packet.instruction_revision=14;
 packet.contacts[0].email="president@exampleclub.org.au";
 packet.contacts[0].role="President";
 const {env,updates,written}=setup({existing,ownerReview:false});
 const r=await importOwnerDirectGameOnPreview(env,packet,NOW);
 assert.equal(r.auto_qualified,0);
 assert.equal(r.held,1);
 assert.equal(updates.length,0);
 assert.equal(written.length,0);
});
test("Unassigned club cannot overwrite an independently reviewed existing recipient",async()=>{
 const existing={...established("president@exampleclub.org.au"),campaign_id:null,
  contact_role:"President",contact_evidence:"Owner case-specific conspicuous-publication review",
  contact_address_source_url:"https://exampleclub.org.au/contact"};
 const packet=sample();packet.instruction_revision=14;
 packet.contacts[0].email="treasurer@exampleclub.org.au";
 const {env,updates,written}=setup({existing});
 const r=await importOwnerDirectGameOnPreview(env,packet,NOW);
 assert.equal(r.auto_qualified,0);assert.equal(r.duplicates,1);
 assert.equal(updates.length,0);assert.equal(written.length,0);
});

test("Source URL with or without root trailing slash preserves exact existing club identity",async()=>{
 const existing={...established("president@exampleclub.org.au"),campaign_id:null,
  source_url:"https://exampleclub.org.au",
  contact_role:"President",contact_basis:"verified_business_relevance",
  contact_evidence:"Owner case-specific conspicuous-publication review",
  contact_address_source_url:"https://exampleclub.org.au/contact"};
 const packet=sample();packet.instruction_revision=14;
 packet.contacts[0].source_url="https://exampleclub.org.au";
 packet.contacts[0].email_source_url="https://exampleclub.org.au/contact";
 packet.contacts[0].email="president@exampleclub.org.au";
 packet.contacts[0].role="President";
 const {env,updates,written}=setup({existing});
 const r=await importOwnerDirectGameOnPreview(env,packet,NOW);
 assert.equal(r.auto_qualified,1);
 assert.equal(updates.length,1);
 assert.ok(written.some(w=>w.sql.includes("INTO acquisition_outreach_drafts")));
});

test("A refreshed packet cannot replace a case-specific owner review with conflicting role or source",async()=>{
 for(const change of [{role:"Secretary"},{source_url:"https://exampleclub.org.au/other"},{email_source_url:"https://exampleclub.org.au/other"}]){
  const existing={...established("president@exampleclub.org.au"),campaign_id:null,contact_role:"President",contact_evidence:"Owner case-specific conspicuous-publication review",contact_address_source_url:"https://exampleclub.org.au/contact"};
  const packet=sample();packet.instruction_revision=14;
  Object.assign(packet.contacts[0],{email:"president@exampleclub.org.au",role:"President"},change);
  const {env,updates,written}=setup({existing});
  const r=await importOwnerDirectGameOnPreview(env,packet,NOW);
  assert.equal(r.auto_qualified,0);assert.equal(r.held,1);assert.equal(updates.length,0);assert.equal(written.length,0);
 }
});
