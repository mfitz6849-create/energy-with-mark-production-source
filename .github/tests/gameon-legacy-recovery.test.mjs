import test from "node:test";
import assert from "node:assert/strict";
import {initialPlan,GAME_ON_CAMPAIGN_ID} from "../../functions/campaign-directions.mjs";
import {GAME_ON_DEFAULT_MESSAGE} from "../../functions/campaign-message.mjs";
import {importOwnerDirectGameOnPreview} from "../../workers/energy-with-mark-follow-up/src/gameon-outreach-preview.js";
import {approvedRelease} from "../../workers/energy-with-mark-follow-up/src/manual-webmail-outreach.js";

const NOW=new Date("2026-11-18T02:30:00Z");
const APPROVED="2026-11-09T00:00:00.000Z",EXPIRES="2026-12-09T00:00:00.000Z";
function plan(){
 const p=initialPlan();p.revision=14;p.campaigns[0].send_share=50;
 const c=p.campaigns.find(x=>x.id===GAME_ON_CAMPAIGN_ID);
 c.status="active";c.sending="owner_approved_campaign_scope";c.send_share=50;
 c.email_message={...GAME_ON_DEFAULT_MESSAGE};
 c.outreach_authorisation={approved_at:APPROVED,expires_at:EXPIRES};
 return p;
}
function packet(revision=13){
 return {schema:"ewm-gameon-qualified-preview-v2",
  batch_id:"39d1ea56-50bc-4f17-8a33-950fbd21da92",
  campaign_id:GAME_ON_CAMPAIGN_ID,instruction_revision:revision,
  producer_checks_complete:true,
  contacts:[{
   business:"Example Community Football Club",contact_name:"Alex",
   email:"secretary@exampleclub.org.au",role:"Club secretary",sector:"club",state:"VIC",
   website:"https://exampleclub.org.au/",
   source_url:"https://exampleclub.org.au/contact",email_source_url:"https://exampleclub.org.au/contact",
   checked_at:"2026-11-18",
   why:"The club website lists junior football teams and community training activities.",
   contact_basis:"verified_business_relevance",
   contact_evidence:"The official club contact page lists its secretary email for club enquiries.",
   role_relevance:"The club secretary can consider a review of the electricity accounts for its facilities.",
   source_verified_by_chatgpt:true,no_solicitation_statement_checked:true,
   recipient_role_relevance_confirmed:true,public_evidence_type:"official_website",
   subject:"Game On funding â€“ getting Example Community Football Club ready for Round 2",
   body:"Hi Alex, I noticed your club has junior teams and community training activities. I offer a free review of facility energy accounts, and can help the committee explore possible future upgrades without assuming eligibility. Would a review help?"
  }]};
}
function fakeEnvironment({policyExpired=false,existing=false,shares=true,usageToday=0}={}){
 const p=plan();if(!shares)p.campaigns[1].send_share=0;
 const autopilot={campaign_id:GAME_ON_CAMPAIGN_ID,status:"active",sector:"club",
  source_restriction:"public_business_source",template_version:"ewm-five-questions-v1",
  objective:"Early energy review for Australian community sporting clubs",
  cta_url:"https://energywithmark.com.au/",approved_at:APPROVED,
  expires_at:policyExpired?"2026-11-17T00:00:00.000Z":EXPIRES,
  max_new_drafts:120,max_daily_drafts:20};
 const live={id:GAME_ON_CAMPAIGN_ID,status:"active",channel:"email",
  objective:autopilot.objective,cta_url:autopilot.cta_url,
  created_by:"system:campaign-research-preparation"};
 const written=[];
 const db={
  prepare(sql){
   return {sql,args:[],
    bind(...args){this.args=args;return this;},
    async first(){
     if(sql.includes("FROM ewm_campaign_autopilot"))return autopilot;
     if(sql.includes("FROM acquisition_campaigns WHERE id="))return live;
     if(sql.includes("FROM acquisition_prospects WHERE"))return existing?{id:"existing"}:null;
     if(sql.includes("SELECT COUNT(*) AS n FROM acquisition_events"))return {n:0};
     if(sql.includes("SELECT COUNT(*) AS total,"))return {total:56,today:usageToday};
     return null;
    }
   };
  },
  async batch(sql){written.push(...sql);return sql.map(()=>({success:true,meta:{changes:1}}));}
 };
 return {env:{DB:db,EWM_MEDIA:{async get(){return {async json(){return p;}};}}},
  written,autopilot,live};
}
test("Revision-13 completed research becomes an exact current-policy Game On release, without sending",async()=>{
 const {env,written,autopilot,live}=fakeEnvironment();
 const result=await importOwnerDirectGameOnPreview(env,packet(),NOW);
 assert.equal(result.status,"owner_direct_gameon_processed");
 assert.equal(result.legacy_recovery,true);
 assert.equal(result.current_instruction_revision,14);
 assert.equal(result.source_instruction_revision,13);
 assert.equal(result.auto_qualified,1);
 assert.equal(result.prepared,0);
 assert.equal(result.external_emails_sent,0);
 const draft=written.find(x=>x.sql.includes("INSERT OR IGNORE INTO acquisition_outreach_drafts"));
 const release=written.find(x=>x.sql.includes("'draft_prepared'"));
 assert.ok(draft&&release,"both exact draft and policy release are required");
 assert.equal(draft.args[6],"review_ready");
 assert.equal(draft.args[9],"system:campaign-autopilot");
 assert.match(draft.args[4],/unsubscribe: https:\/\/energywithmark\.com\.au\/api\/acquisition-unsubscribe\?token=/);
 assert.match(draft.args[4],/Game On: Teaming Up for Climate Action/);
 assert.equal(JSON.parse(draft.args[5]).email_message_revision,1);
 assert.equal(JSON.parse(draft.args[5]).original_instruction_revision,13);
 assert.equal(JSON.parse(release.args[4]).body_sha256,draft.args[7]);
 assert.equal(JSON.parse(release.args[4]).review_action,"campaign_policy_auto_release");
 const row={release_event_type:"draft_prepared",release_json:release.args[4],
  eligibility_snapshot_json:draft.args[5],body_sha256:draft.args[7],
  release_created_by:"system:campaign-autopilot",created_by:"system:campaign-autopilot",
  policy_status:"active",policy_expires_at:autopilot.expires_at,
  policy_approved_at:autopilot.approved_at,policy_template_version:autopilot.template_version,
  policy_sector:"club",policy_source_restriction:"public_business_source",
  policy_objective:autopilot.objective,policy_cta_url:autopilot.cta_url,
  sector:"club",source_type:"public_business_source",contact_suppressed:0,
  campaign_id:GAME_ON_CAMPAIGN_ID,campaign_objective:live.objective,cta_url:live.cta_url};
 assert.equal(approvedRelease(row,NOW),true);
});
test("A legacy packet never grants approval if the existing policy expired",async()=>{
 const {env,written}=fakeEnvironment({policyExpired:true});
 const r=await importOwnerDirectGameOnPreview(env,packet(),NOW);
 assert.equal(r.auto_qualified,0);
 assert.equal(r.held,1);assert.equal(r.prepared,0);
 assert.equal(r.external_emails_sent,0);
 assert.equal(written.some(x=>x.sql.includes("'draft_prepared'")),false);
});
test("Wrong historical revision is rejected rather than silently upgraded",async()=>{
 const {env,written}=fakeEnvironment();
 const r=await importOwnerDirectGameOnPreview(env,packet(12),NOW);
 assert.equal(r.status,"stale_instruction_revision");
 assert.equal(r.current_revision,14);
 assert.equal(written.length,0);
});
test("No approved Game On sending share leaves the recovered contact held",async()=>{
 const {env,written}=fakeEnvironment({shares:false});
 const r=await importOwnerDirectGameOnPreview(env,packet(),NOW);
 assert.equal(r.auto_qualified,0);
 assert.equal(r.held,1);assert.equal(r.prepared,0);
 assert.equal(written.some(x=>x.sql.includes("'draft_prepared'")),false);
});
test("Existing contacts are excluded before a new draft is written",async()=>{
 const {env,written}=fakeEnvironment({existing:true});
 const r=await importOwnerDirectGameOnPreview(env,packet(),NOW);
 assert.equal(r.duplicates,1);
 assert.equal(r.auto_qualified,0);
 assert.equal(written.length,0);
});
test("Owner-direct packet remains send-ready when automated daily drafting is full",async()=>{
 const {env,written}=fakeEnvironment({usageToday:20});
 const r=await importOwnerDirectGameOnPreview(env,packet(14),NOW);
 assert.equal(r.auto_qualified,1);
 assert.equal(r.held,0);
 assert.equal(r.external_emails_sent,0);
 assert.ok(written.some(x=>x.sql.includes("INSERT OR IGNORE INTO acquisition_outreach_drafts")));
 assert.ok(written.some(x=>x.sql.includes("'draft_prepared'")));
});
