import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {approvedRelease,manualWebmailView,manualWebmailQueue,
 manualWebmailReserve,manualWebmailFinish} from "../src/manual-webmail-outreach.js";
import {GAME_ON_MESSAGE_CAMPAIGN_ID} from "../../../functions/campaign-message.mjs";
import {withApprovedEmailSignature} from "../../../functions/owner-signature.mjs";
import {messageForNativeLarkSignature} from "../../../functions/manual-webmail-signature.mjs";
test("manual Lark paste excludes only original plain-text signature and retains approved content",()=>{
 const copy="Hi there,\n\nAn assessment may help.\n\nUnsubscribe: https://energywithmark.com.au/api/acquisition-unsubscribe?token=abc_123";
 const approved=withApprovedEmailSignature(copy);
 assert.equal(messageForNativeLarkSignature(approved),copy+"\n\nKind regards,");
 assert.equal(messageForNativeLarkSignature(approved+"\nExtra unapproved text"),null);
 assert.equal(messageForNativeLarkSignature(copy),null);
 assert.equal(messageForNativeLarkSignature(withApprovedEmailSignature("No unsubscribe")),null);
 assert.equal(messageForNativeLarkSignature(approved.replace("Mark Fitzpatrick","Another sender")),null);
 assert.equal(messageForNativeLarkSignature(""),null);
});
const TODAY=new Date("2026-11-16T00:45:00.000Z");
const HASH="a".repeat(64);
const draft={campaign_id:GAME_ON_MESSAGE_CAMPAIGN_ID,body_sha256:HASH,
 created_by:"system:campaign-autopilot",sector:"club",
 source_type:"public_business_source",contact_suppressed:0,
 policy_status:"active",policy_expires_at:"2026-12-09T01:00:00Z",
 policy_approved_at:"2026-11-09T00:00:00Z",policy_template_version:5,
 policy_sector:"club",policy_source_restriction:"public_business_source",
 policy_objective:"Game On funding",policy_cta_url:"https://example.org.au",
 campaign_objective:"Game On funding",cta_url:"https://example.org.au",
 eligibility_snapshot_json:JSON.stringify({
  approved_campaign_policy:GAME_ON_MESSAGE_CAMPAIGN_ID,template_version:5}),
 release_event_type:"draft_prepared",
 release_json:JSON.stringify({review_action:"campaign_policy_auto_release",
  body_sha256:HASH,policy_campaign_id:GAME_ON_MESSAGE_CAMPAIGN_ID,template_version:5})};
test("manual webmail requires original hash-matched approved release and active policy",()=>{
 assert.equal(approvedRelease(draft,TODAY),true);
 assert.equal(approvedRelease({...draft,body_sha256:"b".repeat(64)},TODAY),false);
 assert.equal(approvedRelease({...draft,contact_suppressed:1},TODAY),false);
 assert.equal(approvedRelease({...draft,policy_status:"paused"},TODAY),false);
 assert.equal(approvedRelease({...draft,policy_expires_at:"2026-11-01T00:00:00Z"},TODAY),false);
 assert.equal(approvedRelease({...draft,release_json:JSON.stringify({
  review_action:"campaign_policy_auto_release",body_sha256:HASH,
  policy_campaign_id:GAME_ON_MESSAGE_CAMPAIGN_ID,template_version:4})},TODAY),false);
 assert.equal(approvedRelease({...draft,release_json:"not json"},TODAY),false);
});
test("upstream releases require exact ChatGPT owner-approved provenance",()=>{
 const row={...draft,created_by:"system:chatgpt-qualified-handoff",
  source_type:"public_business_source",contact_basis:"verified_business_relevance",
  release_created_by:"system:chatgpt-qualified-handoff",
  release_json:JSON.stringify({review_action:"upstream_owner_authorized_release",body_sha256:HASH})};
 assert.equal(approvedRelease(row,TODAY),true);
 assert.equal(approvedRelease({...row,release_created_by:"other"},TODAY),false);
 assert.equal(approvedRelease({...row,contact_basis:"none"},TODAY),false);
 assert.equal(approvedRelease({...row,source_type:"other"},TODAY),false);
});
function sqliteEnvironment(){
 const db=new DatabaseSync(":memory:");
 const create=(table,cols)=>db.exec("CREATE TABLE "+table+" ("+cols.map(c=>c+" TEXT").join(",")+");");
 create("acquisition_outreach_drafts",["id","prospect_id","campaign_id","subject","body","body_sha256",
  "eligibility_snapshot_json","send_after","created_at","follow_up_number","created_by","status"]);
 create("acquisition_prospects",["id","organization_name","contact_name","sector","contact_email","contact_basis",
  "contact_evidence","contact_role","contact_address_source_url","contact_expectation_evidence","source_url",
  "source_checked_at","source_type","contact_suppressed","crm_person_id","crm_opportunity_id","status"]);
 create("acquisition_campaigns",["id","name","status","channel","cta_url","objective","created_by"]);
 create("acquisition_events",["id","idempotency_key","event_type","created_by","details_json"]);
 create("ewm_campaign_autopilot",["campaign_id","status","expires_at","approved_at","template_version",
  "sector","source_restriction","objective","cta_url"]);
 create("acquisition_outreach_deliveries",["id","draft_id","prospect_id","campaign_id","provider",
  "status","error_code","idempotency_key","created_at","provider_draft_id","provider_message_id"]);
 const adapter={prepare(sql){
  const statement=db.prepare(sql);
  return {bind(...args){
   return {first:async()=>statement.get(...args),all:async()=>({results:statement.all(...args)}),
    run:async()=>{const result=statement.run(...args);return {meta:{changes:result.changes}};}};
  },first:async()=>statement.get(),all:async()=>({results:statement.all()})};
 }};
 return {DB:adapter,EWM_MEDIA:{get:async()=>null}};
}
test("read-only queue has compilable SQLite queries and does not send or claim success",async()=>{
 const env=sqliteEnvironment();
 const value=await manualWebmailView(env,TODAY);
 assert.equal(value.reserved,null);
 assert.equal(value.candidate,null);
 assert.equal(value.status,"no_eligible_drafts");
 assert.equal(value.usage.used,0);
 assert.equal(value.usage.warmup.cap,20);
 assert.equal((await manualWebmailQueue(env,TODAY)).rows.length,0);
 assert.equal((await manualWebmailReserve(env,"invalid",true,TODAY)).status,"invalid_draft_id");
 assert.equal((await manualWebmailFinish(env,"invalid","sent",{observed_sent_folder:true},TODAY)).status,"invalid_draft_id");
});
test("outside work hours queue stays closed",async()=>{
 const env=sqliteEnvironment();
 const value=await manualWebmailView(env,new Date("2026-11-15T03:00:00Z"));
 assert.equal(value.status,"outside_send_window");
 assert.equal(value.candidate,null);
});

test("manual webmail cap resets at Melbourne midnight and still counts uncertain reservations today",async()=>{
 const env=sqliteEnvironment();
 const query=env.DB.prepare("INSERT INTO acquisition_outreach_deliveries(id,campaign_id,status,created_at) VALUES(?,?,?,?)");
 for(let i=0;i<20;i++)await query.bind("previous-"+i,GAME_ON_MESSAGE_CAMPAIGN_ID,"sent","2026-11-16 04:10:00").run();
 const now=new Date("2026-11-17T00:00:00Z"); // 11am AEDT Nov 17
 let view=await manualWebmailView(env,now);
 assert.equal(view.usage.used,0);
 assert.equal(view.status,"no_eligible_drafts");
 await query.bind("today-uncertain",GAME_ON_MESSAGE_CAMPAIGN_ID,"uncertain","2026-11-16 14:05:00").run();
 view=await manualWebmailView(env,now);
 assert.equal(view.usage.used,1);
 for(let i=1;i<20;i++)await query.bind("today-"+i,GAME_ON_MESSAGE_CAMPAIGN_ID,"sent","2026-11-16 16:00:00").run();
 view=await manualWebmailView(env,now);
 assert.equal(view.status,"melbourne_daily_cap");
 assert.equal(view.usage.used,20);
});
