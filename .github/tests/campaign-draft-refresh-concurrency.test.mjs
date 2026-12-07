import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {refreshUnsentCampaignDrafts} from "../../functions/campaign-draft-refresh.mjs";
import {GAME_ON_MESSAGE_CAMPAIGN_ID,GAME_ON_DEFAULT_MESSAGE} from "../../functions/campaign-message.mjs";
const campaign={id:GAME_ON_MESSAGE_CAMPAIGN_ID,email_message:{...GAME_ON_DEFAULT_MESSAGE,revision:6}};
const link="https://energywithmark.com.au/api/acquisition-unsubscribe?token=existing-token-123";
const oldHash="a".repeat(64);
function fixture(beforeWrite){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,organization_name TEXT,contact_name TEXT,verified_facts TEXT); CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,subject TEXT,body TEXT,body_sha256 TEXT,status TEXT,eligibility_snapshot_json TEXT,created_at TEXT); CREATE TABLE acquisition_outreach_deliveries(draft_id TEXT,status TEXT);");
 db.prepare("INSERT INTO acquisition_prospects VALUES(?,?,?,?)").run("p","Point Cook Centrals Cricket Club","","Point Cook Centrals lists Featherbrook and Alamanda reserves as home grounds");
 function add(id,revision=1,status="review_ready",snapshot=null,created="2026-11-01"){
  db.prepare("INSERT INTO acquisition_outreach_drafts VALUES(?,?,?,?,?,?,?,?,?)").run(id,"p",campaign.id,"Old subject",link,oldHash,status,snapshot??JSON.stringify({email_message_revision:revision,original_evidence:"retain"}),created);
 }
 const env={DB:{prepare(sql){return {bind(...args){return {async all(){return {results:db.prepare(sql).all(...args)}},async run(){beforeWrite?.(db);return {success:true,meta:db.prepare(sql).run(...args)}}}}}}}};
 return {db,add,env,get:id=>db.prepare("SELECT * FROM acquisition_outreach_drafts WHERE id=?").get(id)};
}
test("Current revisions cannot starve bounded stale-draft selection; refreshed copy stays held",async()=>{
 const f=fixture();for(let i=0;i<65;i++)f.add("current-"+i,6,"review_ready",null,"2026-12-01");
 f.add("stale");const r=await refreshUnsentCampaignDrafts(f.env,campaign);
 assert.equal(r.refreshed,1);assert.equal(r.conflicts,0);
 const d=f.get("stale"),s=JSON.parse(d.eligibility_snapshot_json);
 assert.equal(d.status,"held");assert.notEqual(d.body_sha256,oldHash);assert.equal(s.original_evidence,"retain");assert.equal(s.message_reapproval_required,true);assert.equal(s.email_message_revision,6);assert.ok(d.body.includes(link));
 assert.equal(f.get("current-0").status,"review_ready");assert.equal((await refreshUnsentCampaignDrafts(f.env,campaign)).refreshed,0);
});
test("Concurrent edits, cancellations and deliveries cannot be overwritten",async()=>{
 for(const kind of ["edit","cancel","send","evidence"]){
  let changed=false;const f=fixture(db=>{if(changed)return;changed=true;
   if(kind==="edit")db.prepare("UPDATE acquisition_outreach_drafts SET body=?,body_sha256=? WHERE id='stale'").run("newer body","b".repeat(64));
   if(kind==="cancel")db.exec("UPDATE acquisition_outreach_drafts SET status='cancelled' WHERE id='stale'");
   if(kind==="send")db.exec("INSERT INTO acquisition_outreach_deliveries VALUES('stale','sending')");
   if(kind==="evidence")db.prepare("UPDATE acquisition_outreach_drafts SET eligibility_snapshot_json=? WHERE id='stale'").run('{"newer_evidence":true}');
  });f.add("stale");const r=await refreshUnsentCampaignDrafts(f.env,campaign);
  assert.equal(r.refreshed,0);assert.equal(r.conflicts,1);assert.equal(r.status,"needs_review");
  assert.equal(f.get("stale").body,kind==="edit"?"newer body":link);
  if(kind==="cancel")assert.equal(f.get("stale").status,"cancelled");
  if(kind==="evidence")assert.equal(f.get("stale").eligibility_snapshot_json,'{"newer_evidence":true}');
 }
});
test("Malformed evidence is preserved and held; sent and uncertain records untouched",async()=>{
 const f=fixture();f.add("invalid",1,"review_ready","broken-json");f.add("sent");f.add("uncertain");
 f.db.exec("INSERT INTO acquisition_outreach_deliveries VALUES('sent','sent'),('uncertain','uncertain')");
 const r=await refreshUnsentCampaignDrafts(f.env,campaign);
 assert.equal(r.refreshed,0);assert.equal(r.held,1);assert.equal(f.get("invalid").eligibility_snapshot_json,"broken-json");assert.equal(f.get("invalid").status,"held");
 for(const id of ["sent","uncertain"])assert.equal(f.get(id).status,"review_ready");
});
