import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {checkSourceRelinkInput,refreshExistingContactSource} from "../../functions/existing-contact-source-relink.mjs";
const id="00000000-0000-4000-8000-000000000002",now=new Date("2026-11-18T03:00:00Z");
const body={
 action:"refresh_existing_contact_source",prospect_id:id,organization_name:"Example Gorillas",
 existing_email:"president@new-club.example.org",existing_role:"President",
 original_source_url:"https://old-club.example.com",
 new_main_source_url:"https://new-club.example.org/about-example-jrlfc/",
 new_contact_source_url:"https://new-club.example.org/contact-us/",
 new_role:"President",checked_on:"2026-11-18",
 identity_evidence:"The current official Example Junior Rugby League Football Club website explicitly says its club is known as the Gorillas, proving this is the same organisation as the saved Example Gorillas research entry.",
 contact_evidence:"The official club Contact Us page directly publishes its current president Example Contact at president@new-club.example.org for club correspondence, and the role remains President.",
 checked_organization:true,checked_published_address:true,
 no_solicitation_notice:false,understand_not_consent:true
};
function fixture(){
 const d=new DatabaseSync(":memory:");
 d.exec("CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,organization_name TEXT,contact_email TEXT,contact_role TEXT,source_url TEXT,contact_address_source_url TEXT,source_checked_at TEXT,contact_evidence TEXT,contact_basis TEXT,contact_suppressed INTEGER,campaign_id TEXT,status TEXT,website_url TEXT,idempotency_key TEXT,updated_at TEXT);");
 d.exec("CREATE TABLE people(email TEXT,do_not_contact INTEGER);");
 d.exec("CREATE TABLE lark_mail_messages(from_email TEXT,folder_id TEXT,to_json TEXT);");
 d.exec("CREATE TABLE acquisition_outreach_drafts(prospect_id TEXT);");
 d.exec("CREATE TABLE acquisition_outreach_deliveries(prospect_id TEXT);");
 d.exec("CREATE TABLE acquisition_events(id TEXT PRIMARY KEY,prospect_id TEXT,event_type TEXT,source_reference TEXT,details_json TEXT,idempotency_key TEXT UNIQUE,created_by TEXT,evidence_class TEXT);");
 d.prepare("INSERT INTO acquisition_prospects(id,organization_name,contact_email,contact_role,source_url,contact_address_source_url,source_checked_at,contact_evidence,contact_basis,contact_suppressed,campaign_id,status,website_url,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,0,NULL,'needs_permission',?,?)").run(
 id,"Example Gorillas","president@new-club.example.org","President","https://old-club.example.com",null,
 "2026-11-01",null,"none","https://old-club.example.com","legacy:example-club");
 return{raw:d,api:{
  prepare(sql){return{bind(...values){return{sql,args:values,
   first:async()=>d.prepare(sql).get(...values),
   run:async()=>{const r=d.prepare(sql).run(...values);return{success:true,meta:{changes:Number(r.changes)}}}
  }}}},
  batch:async(stmts)=>stmts.map(s=>{
   const r=d.prepare(s.sql).run(...s.args);
   return {success:true,meta:{changes:Number(r.changes)}}
  })
 }};
}
test("strict exact official-source evidence and date, no consent claims allowed",()=>{
 assert.equal(checkSourceRelinkInput(body,now).ok,true);
 for(const change of [
  {checked_organization:false},{checked_published_address:false},
  {no_solicitation_notice:true},{understand_not_consent:false},
  {new_contact_source_url:"https://completely-other-site.example.com/contact"},
  {checked_on:"2027-01-01"},{prospect_id:"bad"},
  {contact_evidence:"No actual address is published on this page"}
 ]){
  const r=checkSourceRelinkInput({...body,...change},now);
  assert.equal(r.ok,false,JSON.stringify(change));
 }
});
test("refreshed original source keeps same CRM ID, exact email, research-only status and old evidence audit",async()=>{
 const f=fixture();
 const r=await refreshExistingContactSource({DB:f.api},body,now);
 assert.equal(r.ok,true);
 assert.equal(r.emails_sent,0);assert.equal(r.draft_created,false);
 assert.equal(r.legal_marketing_permission,"not_established");
 const p=f.raw.prepare("SELECT * FROM acquisition_prospects WHERE id=?").get(id);
 assert.equal(p.source_url,"https://new-club.example.org/about-example-jrlfc/");
 assert.equal(p.contact_address_source_url,"https://new-club.example.org/contact-us/");
 assert.equal(p.contact_email,"president@new-club.example.org");
 assert.equal(p.contact_role,"President");
 assert.equal(p.contact_basis,"none");
 assert.equal(p.campaign_id,null);
 assert.equal(p.status,"needs_permission");
 const audit=f.raw.prepare("SELECT details_json FROM acquisition_events WHERE prospect_id=?").get(id);
 const detail=JSON.parse(audit.details_json);
 assert.equal(detail.original_source_url,"https://old-club.example.com");
 assert.equal(detail.marketing_permission,false);
 const again=await refreshExistingContactSource({DB:f.api},body,now);
 assert.equal(again.ok,false);assert.equal(again.status,409);
 f.raw.close();
});
test("suppressed or previously contacted prospect cannot have original contact changed",async()=>{
 const f=fixture();
 f.raw.prepare("INSERT INTO people VALUES(?,1)").run("president@new-club.example.org");
 const r=await refreshExistingContactSource({DB:f.api},body,now);
 assert.equal(r.status,409);
 assert.equal(f.raw.prepare("SELECT source_url FROM acquisition_prospects WHERE id=?").get(id).source_url,"https://old-club.example.com");
 f.raw.close();
});