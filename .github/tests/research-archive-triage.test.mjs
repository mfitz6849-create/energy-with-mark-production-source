import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {classifySavedProspect,classifyArchiveBatch,readArchiveSummary} from "../../functions/research-archive-triage.mjs";
const now=new Date("2026-11-18T00:00:00Z");
const base=(x={})=>({id:"a0000000-0000-4000-8000-000000000001",organization_name:"Example Engineering",
 contact_email:null,contact_basis:"none",contact_role:null,contact_evidence:"",
 contact_address_source_url:null,source_url:"https://engineering.example.au/",
 source_checked_at:"2026-10-29",verified_facts:"CNC machines and welding workshops",
 sector:"industrial",status:"needs_permission",contact_suppressed:0,
 idempotency_key:"national:NAT-00001",...x});
test("classification preserves research and never infers contact permission",()=>{
 const names=new Map([["exampleengineering",[base().id]]]);
 const q=classifySavedProspect(base(),names,now);
 assert.equal(q.stage,"business_contact_discovery");
 assert.equal(q.track,"general_commercial_research");
 assert.equal(q.research_rechecked,false);
 assert.equal(q.marketing_permission_granted,false);
 assert.equal(q.send_ready,false);
 const e=classifySavedProspect(base({contact_email:"office@example.au"}),names,now);
 assert.equal(e.stage,"contact_source_and_permission_review");
 assert.equal(e.complete_contact_source_evidence,false);
});
test("duplicate and restricted businesses are never auto-promoted",()=>{
 const names=new Map([["exampleengineering",[base().id,"a0000000-0000-4000-8000-000000000002"]]]);
 assert.equal(classifySavedProspect(base(),names,now).stage,"identity_review");
 assert.equal(classifySavedProspect(base({contact_suppressed:1}),names,now).stage,"existing_restriction");
});
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_prospects (id TEXT PRIMARY KEY,organization_name TEXT,contact_email TEXT,contact_basis TEXT,contact_role TEXT,contact_evidence TEXT,contact_address_source_url TEXT,source_url TEXT,source_checked_at TEXT,verified_facts TEXT,sector TEXT,status TEXT,contact_suppressed INTEGER,idempotency_key TEXT,campaign_id TEXT,created_by TEXT,state TEXT);");
 db.exec("CREATE TABLE acquisition_outreach_drafts(prospect_id TEXT);");
 db.exec("CREATE TABLE acquisition_events(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,event_type TEXT,source_reference TEXT,details_json TEXT,idempotency_key TEXT UNIQUE,created_by TEXT,evidence_class TEXT);");
 const ins=db.prepare("INSERT INTO acquisition_prospects (id,organization_name,contact_email,contact_basis,contact_role,contact_evidence,contact_address_source_url,source_url,source_checked_at,verified_facts,sector,status,contact_suppressed,idempotency_key,campaign_id,created_by,state) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
 for(const p of [base(),base({id:"a0000000-0000-4000-8000-000000000002",organization_name:"Community Football Club",sector:"club",contact_email:"office@club.example.au",idempotency_key:"national:NAT-00002"})])
  ins.run(p.id,p.organization_name,p.contact_email,p.contact_basis,p.contact_role,p.contact_evidence,p.contact_address_source_url,p.source_url,p.source_checked_at,p.verified_facts,p.sector,p.status,p.contact_suppressed,p.idempotency_key,null,"ewm-scheduled-research-only","VIC");
 const wrapper={
  prepare(sql){return{bind(...args){return {sql,args,async all(){return{success:true,results:db.prepare(sql).all(...args)}},async first(){return db.prepare(sql).get(...args)}}},async all(){return{success:true,results:db.prepare(sql).all()}},async first(){return db.prepare(sql).get()}}},
  async batch(stmts){return stmts.map(s=>({success:true,meta:{changes:Number(db.prepare(s.sql).run(...s.args).changes)}}))}
 };
 return{db,wrapper};
}
test("batch persists idempotent research-only events and leaves original records unchanged",async()=>{
 const f=fixture();
 const first=await classifyArchiveBatch(f.wrapper,"",now);
 assert.equal(first.ok,true);assert.equal(first.processed,2);
 assert.equal(first.new_classifications,2);assert.equal(first.classified,2);
 assert.equal(first.by_stage.business_contact_discovery,1);
 assert.equal(first.by_stage.contact_source_and_permission_review,1);
 assert.equal(first.emails_sent,0);
 assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM acquisition_outreach_drafts").get().n,0);
 assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM acquisition_events").get().n,2);
 const again=await classifyArchiveBatch(f.wrapper,"",now);
 assert.equal(again.new_classifications,0);assert.equal(again.already_classified,2);
 const orig=f.db.prepare("SELECT * FROM acquisition_prospects WHERE id=?").get(base().id);
 assert.equal(orig.campaign_id,null);assert.equal(orig.contact_basis,"none");
 assert.equal(orig.contact_email,null);assert.equal(orig.status,"needs_permission");
 const summary=await readArchiveSummary(f.wrapper);
 assert.equal(summary.not_yet_classified,0);
 const event=f.db.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=?").get(base().id);
 const detail=JSON.parse(event.details_json);
 assert.equal(detail.research_rechecked,false);
 assert.equal(detail.marketing_permission_granted,false);
 assert.equal(detail.original_source_preserved,true);
 f.db.close();
});
