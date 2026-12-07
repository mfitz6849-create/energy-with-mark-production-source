import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {energyDiscoveryPriority,prioritizeDiscoveryBatch,discoveryPrioritySummary,
 storeExistingEmailSourceBatch,emailSourceSummary} from "../../functions/research-recovery-actions.mjs";
const id1="a0000000-0000-4000-8000-000000000001",id2="a0000000-0000-4000-8000-000000000002";
function setup(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_prospects (id TEXT PRIMARY KEY,organization_name TEXT,contact_email TEXT,contact_role TEXT,contact_address_source_url TEXT,contact_evidence TEXT,contact_basis TEXT,contact_suppressed INTEGER,status TEXT,source_url TEXT,source_checked_at TEXT,verified_facts TEXT,sector TEXT,state TEXT,idempotency_key TEXT,campaign_id TEXT,updated_at TEXT);");
 db.exec("CREATE TABLE acquisition_outreach_drafts (prospect_id TEXT);");
 db.exec("CREATE TABLE acquisition_events (id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,event_type TEXT,source_reference TEXT,details_json TEXT,idempotency_key TEXT UNIQUE,created_by TEXT,evidence_class TEXT);");
 const insert=db.prepare("INSERT INTO acquisition_prospects (id,organization_name,contact_email,contact_role,contact_address_source_url,contact_evidence,contact_basis,contact_suppressed,status,source_url,source_checked_at,verified_facts,sector,state,idempotency_key,campaign_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
 insert.run(id1,"Bakery Example",null,null,null,"","none",0,"needs_permission","https://bakery.example.au/contact/","2026-10-29","Onsite commercial ovens, refrigeration and bakery production","business","VIC","national:NAT-00001",null);
 insert.run(id2,"Club Example","contact@club.example.au","General enquiries",null,"Owner-provided contact listing","none",0,"needs_permission","https://club.example.au/contact/","2026-11-01","Community sporting facilities and evening use","club","NSW","national:NAT-00002",null);
 const evt=db.prepare("INSERT INTO acquisition_events (id,prospect_id,event_type,source_reference,details_json,idempotency_key,created_by,evidence_class) VALUES (?,?,'research_logged',?,?,?,'system:owner_archive_triage','owner_reported')");
 evt.run("q1",id1,"https://bakery.example.au/contact/",JSON.stringify({kind:"original_research_triage_v1",stage:"business_contact_discovery"}),"archive-triage:v1:"+id1);
 evt.run("q2",id2,"https://club.example.au/contact/",JSON.stringify({kind:"original_research_triage_v1",stage:"contact_source_and_permission_review"}),"archive-triage:v1:"+id2);
 const api={
  prepare(sql){return{
    bind(...args){return{sql,args,async all(){return {success:true,results:db.prepare(sql).all(...args)}},async first(){return db.prepare(sql).get(...args)},async run(){const r=db.prepare(sql).run(...args);return{success:true,meta:{changes:Number(r.changes)}}}}},
    async all(){return{success:true,results:db.prepare(sql).all()}},
    async first(){return db.prepare(sql).get()}
   }},
  async batch(stmts){return stmts.map(s=>({success:true,meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}}))}
 };
 return {db,api};
}
test("priority score uses only recorded operational evidence",()=>{
 const high=energyDiscoveryPriority({verified_facts:"Bakery production with commercial ovens, refrigeration and cooling plant at factory",sector:"business",state:"VIC",source_url:"https://bakery.example.au"});
 assert.equal(high.tier,"high");assert.equal(high.contact_permission_not_checked,true);
 const uncertain=energyDiscoveryPriority({verified_facts:"Marketing video agency, not PV purchasing intent",sector:"business",source_url:"https://agency.example.au"});
 assert.ok(uncertain.score<high.score);
});
test("batch stores original-fact priority only for contact-discovery stage and is idempotent",async()=>{
 const {db,api}=setup();
 const result=await prioritizeDiscoveryBatch(api,"");
 assert.equal(result.processed,1);assert.equal(result.added,1);
 assert.equal(result.prioritized,1);assert.equal(result.emails_sent,0);
 const twice=await prioritizeDiscoveryBatch(api,"");
 assert.equal(twice.added,0);
 const summary=await discoveryPrioritySummary(api,"high");
 assert.equal(summary.priority_remaining,0);
 assert.equal(summary.priorities_are_research_only,true);
 const old=db.prepare("SELECT contact_email,contact_basis,campaign_id FROM acquisition_prospects WHERE id=?").get(id1);
 assert.equal(old.contact_email,null);assert.equal(old.contact_basis,"none");assert.equal(old.campaign_id,null);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM acquisition_outreach_drafts").get().n,0);
 db.close();
});
test("existing published email evidence updates original source only, never grants marketing permission",async()=>{
 const {db,api}=setup();
 const row={prospect_id:id2,email:"contact@club.example.au",checked_on:"2026-11-18",outcome:"published_email_found",
  page:"https://club.example.au/contact/",excerpt:"General enquiries: contact@club.example.au"};
 const r=await storeExistingEmailSourceBatch(api,[row]);
 assert.equal(r.ok,true);assert.equal(r.source_evidence_completed,1);assert.equal(r.permission_approvals_created,0);assert.equal(r.customer_emails_sent,0);
 const p=db.prepare("SELECT contact_address_source_url,contact_evidence,contact_basis,campaign_id,status FROM acquisition_prospects WHERE id=?").get(id2);
 assert.equal(p.contact_address_source_url,"https://club.example.au/contact/");
 assert.match(p.contact_evidence,/RESEARCH ONLY/);
 assert.equal(p.contact_basis,"none");assert.equal(p.campaign_id,null);assert.equal(p.status,"needs_permission");
 const summary=await emailSourceSummary(api);
 assert.equal(summary.source_reviews,1);assert.equal(summary.source_matches,1);assert.equal(summary.source_evidence_saved,1);
 const repeat=await storeExistingEmailSourceBatch(api,[row]);
 assert.equal(repeat.source_evidence_completed,0);assert.equal(repeat.new_audits,0);
 db.close();
});
test("unconfirmed email or inappropriate context is audit-only, not a source-basis approval",async()=>{
 const {db,api}=setup();
 const row={prospect_id:id2,email:"contact@club.example.au",checked_on:"2026-11-18",outcome:"published_email_found",
  page:"https://club.example.au/privacy-policy",excerpt:"For privacy questions contact@club.example.au"};
 const result=await storeExistingEmailSourceBatch(api,[row]);
 assert.equal(result.source_evidence_completed,0);
 const p=db.prepare("SELECT contact_address_source_url,contact_basis FROM acquisition_prospects WHERE id=?").get(id2);
 assert.equal(p.contact_address_source_url,null);assert.equal(p.contact_basis,"none");
 db.close();
});

test("legacy text-based CRM prospect IDs are valid query cursors, not SQL literals",async()=>{
 const {db,api}=setup();
 const result=await prioritizeDiscoveryBatch(api,"intake-research-e1842b6c28f6e5b7ed443ee420ff36fe");
 assert.equal(result.ok,true);
 assert.equal(result.processed,0);
 const bad=await prioritizeDiscoveryBatch(api,"x'; DELETE FROM acquisition_prospects; --");
 assert.equal(bad.ok,false);
 db.close();
});
