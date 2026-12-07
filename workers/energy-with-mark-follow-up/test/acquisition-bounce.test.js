import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {identifyLarkBounce,classifyLarkDeliveryFailure,processAcquisitionBounce} from "../src/acquisition-bounce.js";

const notice={message_id:"lark-inbound-bounce-123",thread_id:"b-thread",subject:"Example Bakery electricity-bill review",
 head_from:{mail_address:"mailer-daemon@larksuite.com",name:"mailer-daemon"}};
const body='Failed to send "Example Bakery electricity-bill review" to the following recipients:\n'+
 'Recipient\ncontact1@bakery.example.org\nReason\nRecipient domain name resolution is abnormal\n'+
 'Solution\nThe recipient domain name doesn\'t exist or is configured incorrectly.';
const sentAt="2026-11-12T03:46:57.439Z",receivedAt="2026-11-12T03:49:00.000Z";
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec(`
 CREATE TABLE acquisition_prospects(id TEXT PRIMARY KEY,contact_email TEXT,campaign_id TEXT,contact_suppressed INT,status TEXT,updated_at TEXT);
 CREATE TABLE acquisition_outreach_drafts(id TEXT PRIMARY KEY,prospect_id TEXT,subject TEXT,status TEXT);
 CREATE TABLE acquisition_outreach_deliveries(draft_id TEXT,prospect_id TEXT,provider TEXT,status TEXT,provider_message_id TEXT,sent_at TEXT);
 CREATE TABLE acquisition_events(id TEXT PRIMARY KEY,prospect_id TEXT,campaign_id TEXT,event_type TEXT,
  evidence_class TEXT,source_reference TEXT,details_json TEXT,idempotency_key TEXT UNIQUE,created_by TEXT,occurred_at TEXT);
 CREATE TABLE lark_mail_messages(message_id TEXT PRIMARY KEY,thread_id TEXT,folder_id TEXT,subject TEXT,
 from_email TEXT,from_name TEXT,to_json TEXT,received_at TEXT,body_text TEXT,attachments_json TEXT,
 person_id TEXT,enquiry_id TEXT,synced_at TEXT);
 CREATE TABLE acquisition_campaigns(id TEXT PRIMARY KEY,status TEXT);
 INSERT INTO acquisition_campaigns VALUES ('general','active'),('gameon','active');
 INSERT INTO acquisition_prospects VALUES ('lawash','contact1@bakery.example.org','general',0,'qualified',NULL),
  ('club','contact1@club.example.org','gameon',0,'qualified',NULL);
 INSERT INTO acquisition_outreach_drafts VALUES ('draft-lawash','lawash','Example Bakery electricity-bill review','review_ready'),
  ('draft-club','club','Game On funding: Club Round 2','review_ready'),
  ('draft-next','lawash','Another Lawash message','review_ready');
 INSERT INTO acquisition_outreach_deliveries VALUES ('draft-lawash','lawash','lark_mail','sent',
 'OTg0NDhiMDMtZTNiNC00NzRiLTk0MDgtNDYxZTcwYzNhMmQ1','2026-11-12T03:46:57.439Z');
 `);
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);return{bind(...args){return{
  all:async()=>({results:stmt.all(...args)}),first:async()=>stmt.get(...args),
  run:async()=>({meta:{changes:stmt.run(...args).changes}})};}}}}};
 return {db,env};
}
test("recognises genuine Lawash Lark mailer-daemon report",()=>{
 const parsed=identifyLarkBounce(notice,body);
 assert.equal(parsed?.valid,true);
 assert.deepEqual(parsed?.recipients,["contact1@bakery.example.org"]);
 assert.equal(parsed?.reason,"Recipient domain name resolution is abnormal");
});
test("a genuine matched bounce is stored once and suppresses ONLY recipient",async()=>{
 const {db,env}=fixture();
 const outcome=await processAcquisitionBounce(env,notice,receivedAt,body);
 assert.deepEqual({matched:outcome.matched,recorded:outcome.recorded,suppressed:outcome.suppressed},{matched:1,recorded:1,suppressed:1});
 const lawash=db.prepare("SELECT status,contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get();
 assert.equal(lawash.status,"disqualified");
 assert.equal(lawash.contact_suppressed,1);
 const club=db.prepare("SELECT status,contact_suppressed FROM acquisition_prospects WHERE id='club'").get();
 assert.equal(club.status,"qualified");
 assert.equal(club.contact_suppressed,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events WHERE event_type='bounce'").get().n,1);
 assert.equal(db.prepare("SELECT status FROM acquisition_outreach_drafts WHERE id='draft-next'").get().status,"held");
 assert.equal(db.prepare("SELECT status FROM acquisition_outreach_deliveries WHERE draft_id='draft-lawash'").get().status,"sent");
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_campaigns WHERE status='active'").get().n,2);
 assert.equal(db.prepare("SELECT body_text FROM lark_mail_messages WHERE message_id='lark-inbound-bounce-123'").get().body_text,
  "Delivery failure: Recipient domain name resolution is abnormal");
 const again=await processAcquisitionBounce(env,notice,receivedAt,body);
 assert.equal(again.recorded,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events WHERE event_type='bounce'").get().n,1);
 db.close();
});
test("previously screenshot-recorded bounce is not duplicated by later Lark sync",async()=>{
 const {db,env}=fixture();
 db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?,?,?,?,?,?,?)").run("prior","lawash","general","bounce",
  "owner_reported","screenshot","{}","bounce:lark:OTg0NDhiMDMtZTNiNC00NzRiLTk0MDgtNDYxZTcwYzNhMmQ1","owner",receivedAt);
 const outcome=await processAcquisitionBounce(env,notice,receivedAt,body);
 assert.equal(outcome.recorded,0);
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,1);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events").get().n,1);
 db.close();
});
test("spoofed notices or unlinked recipient/subject never suppress",async()=>{
 const {db,env}=fixture();
 assert.equal(identifyLarkBounce({...notice,head_from:{mail_address:"attacker@example.com"}},body),null);
 assert.equal((await processAcquisitionBounce(env,{...notice,head_from:{mail_address:"attacker@example.com"}},receivedAt,body)).checked,false);
 assert.equal((await processAcquisitionBounce(env,notice,receivedAt,body.replace("bakery.example.org","other.org.au"))).matched,0);
 assert.equal((await processAcquisitionBounce(env,notice,receivedAt,body.replace("Example Bakery electricity-bill review","A different subject"))).matched,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events").get().n,0);
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,0);
 db.close();
});
test("ambiguous duplicate sends are held for manual matching without suppression",async()=>{
 const {db,env}=fixture();
 db.prepare("INSERT INTO acquisition_outreach_drafts VALUES (?,?,?,?)").run("draft-duplicate","lawash","Example Bakery electricity-bill review","review_ready");
 db.prepare("INSERT INTO acquisition_outreach_deliveries VALUES (?,?,?,?,?,?)").run("draft-duplicate","lawash","lark_mail","sent","another-provider-id","2026-11-12T03:46:30.000Z");
 const result=await processAcquisitionBounce(env,notice,receivedAt,body);
 assert.equal(result.unmatched,true);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events").get().n,0);
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,0);
 db.close();
});

// Regression: the Lark UI frequently reports generic "Unknown error" even
// when the actual delivery code appears in Administrator diagnostic information.
const unknownErrorBody=(diagnostic)=>
 'Failed to send "Example Bakery electricity-bill review" to the following recipients:\n'+
 'Recipient\ncontact1@bakery.example.org\nReason\nUnknown error\n'+
 'Solution\nPlease contact the email administrator\n'+
 'Administrator diagnostic information\n'+diagnostic;

test("Microsoft 421 4.3.2 is recorded as temporary, never a bad address",async()=>{
 const {db,env}=fixture();
 const diagnostic="421 4.3.2 The maximum number of concurrent connections per resource forest has exceeded a limit, closing transmission channel";
 const parsed=identifyLarkBounce(notice,unknownErrorBody(diagnostic));
 assert.equal(parsed.valid,true);
 assert.equal(parsed.failure.disposition,"temporary");
 assert.equal(parsed.failure.smtp_code,"421 4.3.2");
 const result=await processAcquisitionBounce(env,notice,receivedAt,unknownErrorBody(diagnostic));
 assert.equal(result.matched,1);
 assert.equal(result.deferred_recorded,1);
 assert.equal(result.recorded,0);
 assert.equal(result.suppressed,0);
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,0);
 const event=db.prepare("SELECT event_type,details_json FROM acquisition_events").get();
 assert.equal(event.event_type,"provider_blocked");
 const details=JSON.parse(event.details_json);
 assert.equal(details.recipient_delivery,"temporarily_failed");
 assert.equal(details.automatic_retry_permitted,false);
 assert.equal(details.retry_policy,"verify_provider_recovery_and_delivery_before_retry");
 assert.ok(details.retry_not_before);
 assert.equal(db.prepare("SELECT status FROM acquisition_outreach_drafts WHERE id='draft-next'").get().status,"held");
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_campaigns WHERE status='active'").get().n,2);
 const repeated=await processAcquisitionBounce(env,notice,receivedAt,unknownErrorBody(diagnostic));
 assert.equal(repeated.deferred_recorded,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events").get().n,1);
 db.close();
});

test("complaint deferral creates reputation hold without automatic retry or contact suppression",async()=>{
 const {db,env}=fixture();
 const diagnostic="450 4.7.1 Deferred due to complaints E016 [RCPT_TO] mx1.email-hosting.net.au:25 Failed";
 const classified=classifyLarkDeliveryFailure("Unknown error",diagnostic);
 assert.equal(classified.disposition,"reputation_hold");
 const result=await processAcquisitionBounce(env,notice,receivedAt,unknownErrorBody(diagnostic));
 assert.equal(result.reputation_recorded,1);
 assert.equal(result.suppressed,0);
 const event=db.prepare("SELECT event_type,details_json FROM acquisition_events").get();
 assert.equal(event.event_type,"provider_blocked");
 assert.equal(JSON.parse(event.details_json).retry_policy,"owner_review_required");
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,0);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_campaigns WHERE status='active'").get().n,2);
 db.close();
});

test("unclassified provider failure is recorded for review, never silently suppressed or resent",async()=>{
 const {db,env}=fixture();
 const result=await processAcquisitionBounce(env,notice,receivedAt,unknownErrorBody("998 ips list is empty"));
 assert.equal(result.unclassified_recorded,1);
 assert.equal(result.recorded,0);
 assert.equal(result.suppressed,0);
 assert.equal(db.prepare("SELECT event_type FROM acquisition_events").get().event_type,"provider_blocked");
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,0);
 db.close();
});


// Simulate the next normal Inbox poll encountering a notice already reconciled
// with its original provider message ID. This tests intake idempotence without
// sending a test email or changing the live CRM.
for (const [label,diagnostic,disposition] of [
 ["Microsoft 421","421 4.3.2 The maximum number of concurrent connections per resource forest has exceeded a limit","temporary"],
 ["Example Club-style complaints","450 4.7.1 Deferred due to complaints E016","reputation_hold"]
]) {
 test("Later Lark intake preserves a manually reconciled "+label+" event without retry or suppression",async()=>{
  const {db,env}=fixture();
  const providerMessageId="OTg0NDhiMDMtZTNiNC00NzRiLTk0MDgtNDYxZTcwYzNhMmQ1";
  const key="bounce:lark:"+providerMessageId;
  const stored=JSON.stringify({provider:"lark_mail",provider_accepted:true,
   disposition,automatic_retry_permitted:false,recipient:"contact1@bakery.example.org",
   lark_sent_message_id:providerMessageId,from_lark_notice_id:notice.message_id});
  db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?,?,?,?,?,?,?)").run(
   "owner-reconciled","lawash","general","provider_blocked","provider_confirmed",
   notice.message_id,stored,key,"system:manual-lark-notice-reconciliation",receivedAt);
  const outcome=await processAcquisitionBounce(env,notice,receivedAt,unknownErrorBody(diagnostic));
  assert.equal(outcome.matched,1);
  assert.equal(outcome.recorded,0);
  assert.equal(outcome.deferred_recorded,0);
  assert.equal(outcome.reputation_recorded,0);
  assert.equal(outcome.suppressed,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events").get().n,1);
  const event=db.prepare("SELECT created_by,details_json FROM acquisition_events WHERE idempotency_key=?").get(key);
  assert.equal(event.created_by,"system:manual-lark-notice-reconciliation");
  assert.equal(JSON.parse(event.details_json).automatic_retry_permitted,false);
  assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_campaigns WHERE status='active'").get().n,2);
  const twice=await processAcquisitionBounce(env,notice,receivedAt,unknownErrorBody(diagnostic));
  assert.equal(twice.matched,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events").get().n,1);
  db.close();
 });
}

const dynamixNotice={message_id:"lark-dynamix-failure-2026-11-13",thread_id:"dynamix-thread",
 subject:"Example Fabrication's workshop electricity costs",
 head_from:{mail_address:"mailer-daemon@larksuite.com",name:"mailer-daemon"}};
const dynamixDiagnostic="421 4.3.2 The maximum number of concurrent connections per resource forest has exceeded a limit, closing transmission channel. pod.example.org. PRX8 [Name=InboundProxyTrackingAgent][AGT=IPT][MxId=1111111111111111] [ mx-a.example.org 2026-11-13T05:35:01.591Z 3333333333333333] [DATA_END] [fabrication-example-org.mail.protection.outlook.com.:25 192.0.2.5] Failed";
const dynamixBody=[
 'Failed to send "Example Fabrication\'s workshop electricity costs" to the following recipients:',
 "Recipient","contact1@fabrication.example.org","Reason","Unknown error",
 "Solution","Please contact the email administrator",
 "Administrator diagnostic information",dynamixDiagnostic
].join("\n");

test("Example Fabrication's complete Microsoft diagnostic is classified as a temporary deferral",()=>{
 const parsed=identifyLarkBounce(dynamixNotice,dynamixBody);
 assert.equal(parsed.valid,true);
 assert.equal(parsed.subject,"Example Fabrication's workshop electricity costs");
 assert.deepEqual(parsed.recipients,["contact1@fabrication.example.org"]);
 assert.equal(parsed.diagnostic,dynamixDiagnostic);
 assert.equal(parsed.failure.disposition,"temporary");
 assert.equal(parsed.failure.smtp_code,"421 4.3.2");
 assert.equal(parsed.failure.retry_after_hours,24);
});

test("the exact legacy Lark bounce is reclassified without clearing suppression or opt-out",async()=>{
 const {db,env}=fixture();
 const providerMessageId="OTg0NDhiMDMtZTNiNC00NzRiLTk0MDgtNDYxZTcwYzNhMmQ1";
 const key="bounce:lark:"+providerMessageId;
 const legacy=JSON.stringify({provider:"lark_mail",provider_accepted:true,
  recipient_delivery:"bounced",recipient:"contact1@bakery.example.org",
  diagnostic:"Unknown error",from_lark_notice_id:notice.message_id,
  lark_sent_message_id:providerMessageId,send_at:sentAt,received_at:receivedAt,
  automatic_retry_permitted:false});
 db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?,?,?,?,?,?,?)").run(
  "legacy-bounce","lawash","general","bounce","provider_confirmed",
  notice.message_id,legacy,key,"scheduled-lark-bounce",receivedAt);
 db.prepare("UPDATE acquisition_prospects SET contact_suppressed=1,status='disqualified' WHERE id='lawash'").run();
 db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?,?,?,?,?,?,?)").run(
  "legitimate-optout","lawash","general","unsubscribed","provider_confirmed",
  "unsubscribe-link",JSON.stringify({reason:"owner-approved unsubscribe"}),
  "unsubscribe:lawash:2026-11-12","scheduled-lark-unsubscribe",receivedAt);
 const outcome=await processAcquisitionBounce(env,notice,receivedAt,
  unknownErrorBody("421 4.3.2 temporary connection limit"));
 assert.equal(outcome.reclassified,1);
 assert.equal(outcome.deferred_recorded,0);
 assert.equal(outcome.recorded,0);
 const event=db.prepare("SELECT event_type,details_json FROM acquisition_events WHERE idempotency_key=?").get(key);
 assert.equal(event.event_type,"provider_blocked");
 assert.equal(JSON.parse(event.details_json).disposition,"temporary");
 assert.equal(db.prepare("SELECT COUNT(*) n FROM acquisition_events WHERE event_type='unsubscribed'").get().n,1);
 const prospect=db.prepare("SELECT contact_suppressed,status FROM acquisition_prospects WHERE id='lawash'").get();
 assert.equal(prospect.contact_suppressed,1);
 assert.equal(prospect.status,"disqualified");
 const repeated=await processAcquisitionBounce(env,notice,receivedAt,
  unknownErrorBody("421 4.3.2 temporary connection limit"));
 assert.equal(repeated.reclassified,0);
 assert.equal(repeated.deferred_recorded,0);
 db.close();
});

test("a stored explicit permanent delivery failure cannot be downgraded",async()=>{
 const {db,env}=fixture();
 const providerMessageId="OTg0NDhiMDMtZTNiNC00NzRiLTk0MDgtNDYxZTcwYzNhMmQ1";
 const key="bounce:lark:"+providerMessageId;
 const permanent=JSON.stringify({provider:"lark_mail",provider_accepted:true,
  recipient_delivery:"bounced",disposition:"permanent",smtp_code:"550 5.1.1",
  retry_policy:"none",lark_sent_message_id:providerMessageId});
 db.prepare("INSERT INTO acquisition_events VALUES (?,?,?,?,?,?,?,?,?,?)").run(
  "permanent-bounce","lawash","general","bounce","provider_confirmed",
  "earlier-permanent-notice",permanent,key,"scheduled-lark-bounce",receivedAt);
 db.prepare("UPDATE acquisition_prospects SET contact_suppressed=1,status='disqualified' WHERE id='lawash'").run();
 const outcome=await processAcquisitionBounce(env,notice,receivedAt,
  unknownErrorBody("421 4.3.2 temporary connection limit"));
 assert.equal(outcome.reclassified,0);
 assert.equal(outcome.deferred_recorded,0);
 const event=db.prepare("SELECT event_type,details_json FROM acquisition_events WHERE idempotency_key=?").get(key);
 assert.equal(event.event_type,"bounce");
 assert.equal(JSON.parse(event.details_json).disposition,"permanent");
 assert.equal(db.prepare("SELECT contact_suppressed FROM acquisition_prospects WHERE id='lawash'").get().contact_suppressed,1);
 db.close();
});


const curranNotice={message_id:"lark-curran-failure-2026-11-13",thread_id:"curran-thread",
 subject:"Example Engineering's workshop electricity costs",
 head_from:{mail_address:"mailer-daemon@larksuite.com",name:"mailer-daemon"}};
const curranDiagnostic="421 4.3.2 The maximum number of concurrent connections per resource forest has exceeded a limit, closing transmission channel. pod.example.org. PRX8 [Name=InboundProxyTrackingAgent][AGT=IPT][MxId=2222222222222222] [ mx-b.example.org 2026-11-13T06:50:14.808Z 4444444444444444] [DATA_END] [engineering-example-org.mail.protection.outlook.com.:25 192.0.2.54] Failed";
const curranBody=[
 'Failed to send "Example Engineering\'s workshop electricity costs" to the following recipients:',
 "Recipient","contact1@engineering.example.org","Reason","Unknown error",
 "Solution","Please contact the email administrator",
 "Administrator diagnostic information",curranDiagnostic
].join("\n");

test("Curran's complete Microsoft diagnostic parses despite the apostrophe in its subject",()=>{
 const parsed=identifyLarkBounce(curranNotice,curranBody);
 assert.equal(parsed.valid,true);
 assert.equal(parsed.subject,"Example Engineering's workshop electricity costs");
 assert.deepEqual(parsed.recipients,["contact1@engineering.example.org"]);
 assert.equal(parsed.diagnostic,curranDiagnostic);
 assert.equal(parsed.failure.disposition,"temporary");
 assert.equal(parsed.failure.smtp_code,"421 4.3.2");
});
