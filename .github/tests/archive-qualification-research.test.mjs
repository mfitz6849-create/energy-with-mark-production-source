import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {validateCaseAssessment,recordArchiveQualification,archiveQualificationSummary} from "../../functions/archive-qualification-research.mjs";
const now=new Date("2026-11-18T02:30:00Z");
const ID="a0000000-0000-4000-8000-000000000001",SOURCE="https://exampleclub.org.au/contact/";
const valid={prospect_id:ID,outcome:"owner_case_review",evidence_url:SOURCE,checked_on:"2026-11-18",
 reason:"The official club committee publishes the president as a contact for general club business, but the owner must review the exact marketing consent basis."};
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,organization_name TEXT,source_url TEXT,contact_address_source_url TEXT,contact_email TEXT,contact_role TEXT,contact_basis TEXT,contact_suppressed INTEGER,campaign_id TEXT,status TEXT,idempotency_key TEXT);");
 db.exec("CREATE TABLE acquisition_events(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,event_type TEXT,source_reference TEXT,details_json TEXT,idempotency_key TEXT UNIQUE,created_by TEXT,evidence_class TEXT);");
 db.exec("CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY,prospect_id TEXT);");
 db.prepare("INSERT INTO acquisition_prospects VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(ID,"Club Example",SOURCE,SOURCE,"president@exampleclub.org.au","President","none",0,null,"needs_permission","national:NAT-111");
 const api={prepare(sql){return{bind(...args){return{async first(){return db.prepare(sql).get(...args)},async run(){const x=db.prepare(sql).run(...args);return{success:true,meta:{changes:Number(x.changes)}}}}},async all(){return{success:true,results:db.prepare(sql).all()}}}}};
 return{db,api};
}
test("reject unsupported stage, source and future evidence date",()=>{
 assert.equal(validateCaseAssessment(valid,now).ok,true);
 assert.equal(validateCaseAssessment({...valid,outcome:"send_ready"},now).ok,false);
 assert.equal(validateCaseAssessment({...valid,checked_on:"2027-12-01"},now).ok,false);
 assert.equal(validateCaseAssessment({...valid,prospect_id:"a' OR 1=1--"},now).ok,false);
});
test("owner-review candidate creates research audit only, without permission or send",async()=>{
 const {db,api}=fixture();
 const r=await recordArchiveQualification(api,[valid],now);
 assert.equal(r.ok,true);assert.equal(r.written,1);
 assert.equal(r.marketing_permissions_created,0);
 assert.equal(r.send_ready_created,0);assert.equal(r.customer_emails_sent,0);
 const original=db.prepare("SELECT contact_basis,status,campaign_id FROM acquisition_prospects WHERE id=?").get(ID);
 assert.equal(original.contact_basis,"none");assert.equal(original.status,"needs_permission");
 assert.equal(original.campaign_id,null);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM acquisition_outreach_drafts").get().n,0);
 const event=db.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=?").get(ID);
 assert.equal(JSON.parse(event.details_json).owner_attestation,false);
 assert.equal(JSON.parse(event.details_json).marketing_consent_granted,false);
 const sum=await archiveQualificationSummary(api);
 assert.equal(sum.assessed,1);assert.equal(sum.owner_confirmation_needed,1);
 const again=await recordArchiveQualification(api,[valid],now);
 assert.equal(again.written,0);
 db.close();
});
test("no source match or no role evidence cannot become owner review candidate",async()=>{
 const {db,api}=fixture();
 const wrong=await recordArchiveQualification(api,[{...valid,evidence_url:"https://otherdomain.example.net/contact/"}],now);
 assert.equal(wrong.written,0);assert.equal(wrong.not_eligible,1);
 const altered=await recordArchiveQualification(api,[{...valid,prospect_id:ID,outcome:"role_unsuitable"}],now);
 assert.equal(altered.written,1);
 db.close();
});
test("current record cannot be assessed after suppression or assignment",async()=>{
 const {db,api}=fixture();
 db.prepare("UPDATE acquisition_prospects SET contact_suppressed=1 WHERE id=?").run(ID);
 const r=await recordArchiveQualification(api,[valid],now);
 assert.equal(r.written,0);assert.equal(r.not_eligible,1);
 db.close();
});