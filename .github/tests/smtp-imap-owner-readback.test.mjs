import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {readMailSystemSnapshot} from "../../functions/mail-system-readback.mjs";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
function fixture(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE lark_mail_folder_sync_state ("+
  "folder_id TEXT PRIMARY KEY,page_token TEXT,backfill_complete INTEGER,updated_at TEXT);"+
  "CREATE TABLE acquisition_outreach_deliveries (status TEXT,created_at TEXT)");
 const selectSql=[];
 const bound={
  prepare(sql){
   assert.match(sql,/^\s*SELECT\b/i,"This report must never modify D1");
   selectSql.push(sql);
   const statement=db.prepare(sql);
   let values=[];
   return {
    bind(...args){values=args;return this;},
    async all(){return {results:statement.all(...values)};},
    async first(){return statement.get(...values);}
   };
  }
 };
 return {db,bound,selectSql};
}
function state(db,id,token,complete,updated="2026-11-22 00:01:31"){
 db.prepare("INSERT INTO lark_mail_folder_sync_state VALUES (?,?,?,?)")
  .run(id,token,complete,updated);
}
test("Production D1 snapshot reports real held and resolved counts without guessing Inbox remaining",async()=>{
 const {db,bound,selectSql}=fixture();
 state(db,"IMAP:INBOX","1:107",0);
 state(db,"SMTP:AUTH","tls_auth_ok",1,"2026-11-21 21:31:36");
 state(db,"IMAP:RUN_STATUS","error:imap_delivery_notice_requires_review",0,"2026-11-22 00:02:00");
 state(db,"IMAP:HOLD:1:42","oversize:2081384",0);
 state(db,"IMAP:HOLD:1:43","missing_internaldate",0);
 state(db,"IMAP:HOLD:1:44","reconciled",1);
 const send=db.prepare("INSERT INTO acquisition_outreach_deliveries VALUES (?,?)");
 send.run("sent","2026-11-22 00:02:00");
 send.run("uncertain","2026-11-22 02:00:00");
 send.run("sent","2026-11-21 02:00:00");
 const result=await readMailSystemSnapshot(bound,new Date("2026-11-22T06:00:00.000Z"));
 assert.equal(result.schema,"ewm-owner-mail-readback-v1");
 assert.equal(result.inbox.checkpoint,"1:107");
 assert.equal(result.inbox.backfill_complete,false);
 assert.equal(result.inbox.remaining_unverified,true);
 assert.equal(result.inbox.checkpoint_updated_at_utc,"2026-11-22T00:01:31Z");
 assert.deepEqual(result.holds,{unresolved:2,missing_date:1,oversized:1,other:0,resolved:1,
  header_triaged:0,header_unavailable:0,body_unavailable:0,recovered_oversize:0,possible_bounce:0,possible_optout:0,review_codes:[]});
 assert.equal(result.smtp_auth.confirmed,true);
 assert.equal(result.inbound_ready,false);
 assert.deepEqual(result.last_imap_run,{
  status:"error:imap_delivery_notice_requires_review",
  recorded_at_utc:"2026-11-22T00:02:00Z"
 });
 assert.equal(result.melbourne_today.since_utc,"2026-11-21T13:00:00.000Z");
 assert.equal(result.melbourne_today.attempts,2);
 assert.equal(result.melbourne_today.provider_accepted_not_delivered,1);
 assert.equal(result.melbourne_today.uncertain,1);
 assert.equal(result.outbound_release,"not_verified_by_this_readback");
 assert.equal(result.customer_email_sent_by_this_endpoint,0);
 assert.equal(selectSql.length,4);
 db.close();
});
test("Backfill is ready in D1 only after cursor completion AND every held message resolved",async()=>{
 const {db,bound}=fixture();
 state(db,"IMAP:INBOX","1:557",1);
 state(db,"SMTP:AUTH","tls_auth_ok",1);
 state(db,"IMAP:HOLD:1:43","reconciled",1);
 const result=await readMailSystemSnapshot(bound,new Date("2026-11-22T06:00:00.000Z"));
 assert.equal(result.inbound_ready,true);
 assert.equal(result.holds.unresolved,0);
 assert.equal(result.holds.resolved,1);
 assert.equal(result.melbourne_today.attempts,0);
 db.close();
});
test("A missing SMTP auth row cannot be treated as verified authentication",async()=>{
 const {db,bound}=fixture();
 state(db,"IMAP:INBOX","1:20",0);
 const result=await readMailSystemSnapshot(bound,new Date("2026-11-22T06:00:00.000Z"));
 assert.equal(result.smtp_auth.confirmed,false);
 assert.equal(result.holds.unresolved,0);
 assert.equal(result.inbox.remaining_unverified,true);
 db.close();
});
test("Readback fails closed when D1 is unavailable",async()=>{
 await assert.rejects(()=>readMailSystemSnapshot(null,new Date()),/mail_status_database_unavailable/);
 const broken={prepare(){throw Error("D1 down")}};
 await assert.rejects(()=>readMailSystemSnapshot(broken,new Date()),/D1 down/);
});
test("Owner route reuses strict Cloudflare Access and does not expose public D1 or mailing operations",()=>{
 const route=read("../..//functions/api/crm/smtp-imap-readback.ts");
 assert.match(route,/isOwnerApplicationHost\(new URL\(request\.url\)\.hostname\)/);
 assert.match(route,/await requireOwner\(request,env\)/);
 assert.match(route,/onRequestGet/);
 assert.match(route,/\"cache-control\":\"private, no-store\"/);
 assert.match(route,/\"x-robots-tag\":\"noindex, nofollow\"/);
 assert.doesNotMatch(route,/onRequestPost|onRequestPut|onRequestPatch|onRequestDelete/);
 assert.doesNotMatch(route,/sendMail|submitLarkSmtp|runScheduledAcquisitionOutreach|UPDATE\s|INSERT\s|DELETE\s/i);
});
test("Existing System Health page has only a read/copy flow, no new control centre or release button",()=>{
 const html=read("../../crm/system-health/index.html");
 const script=read("../../crm/system-health/email-readback.mjs");
 assert.match(html,/id="ewm-smtp-imap-readback"/);
 assert.match(html,/Copy report for ChatGPT/);
 assert.match(html,/email-readback\.mjs/);
 assert.match(script,/fetch\("\/api\/crm\/smtp-imap-readback"/);
 assert.match(script,/method:"GET"/);
 assert.match(script,/navigator\.clipboard\.writeText\(report\)/);
 assert.doesNotMatch(script,/method:"POST"|method:"PUT"|method:"DELETE"|submitLarkSmtp|SMTP_SEND_RELEASE|ACQUISITION_OUTREACH_ENABLED/);
});


test("Owner report shows last sanitized IMAP error and deliberately omits mailbox content",()=>{
 const script=read("../../crm/system-health/email-readback.mjs");
 const backend=read("../../functions/mail-system-readback.mjs");
 const worker=read("../../workers/energy-with-mark-follow-up/src/index.js");
 assert.match(script,/Latest IMAP scheduled run:/);
 assert.match(script,/Latest IMAP run recorded Melbourne:/);
 assert.match(backend,/'IMAP:RUN_STATUS'/);
 assert.match(worker,/recordImapRunState/);
 assert.match(worker,/await recordImapRunState\(env.DB,"error:"/);
 assert.match(worker,/await recordImapRunState\(env.DB,"ok:"/);
 assert.doesNotMatch(backend,/head_from|message_body|body_text|contact_email|contact_address_source_url/);
});


test("Owner report classifies holds without exposing email headers or UID identities",async()=>{
 const {db,bound}=fixture();
 state(db,"IMAP:INBOX","1:307",0);
 state(db,"IMAP:HOLD:1:10","oversize:5000000:header_triaged_possible_bounce",0);
 state(db,"IMAP:HOLD:1:11","oversize:2000000:header_triaged_possible_optout",0);
 state(db,"IMAP:HOLD:1:12","oversize:3000000:header_triaged_other",0);
 state(db,"IMAP:HOLD:1:13","oversize:3000000:header_unavailable",0);
 state(db,"IMAP:HOLD:1:14","review:imap_delivery_notice_requires_review",0);
 const r=await readMailSystemSnapshot(bound,new Date("2026-11-22T06:00:00Z"));
 assert.equal(r.holds.unresolved,5);
 assert.equal(r.holds.oversized,4);
 assert.equal(r.holds.header_triaged,3);
 assert.equal(r.holds.header_unavailable,1);
 assert.equal(r.holds.body_unavailable,0);
 assert.equal(r.holds.recovered_oversize,0);
 assert.equal(r.holds.possible_bounce,1);
 assert.equal(r.holds.possible_optout,1);
 assert.equal(r.holds.other,1);
 assert.deepEqual(r.holds.review_codes,[{reason:"review:imap_delivery_notice_requires_review",count:1}]);
 assert.equal(JSON.stringify(r).includes("IMAP:HOLD:1:10"),false);
 assert.equal(r.inbound_ready,false,"A header classification never clears a hold");
 db.close();
});
test("Owner report shows remaining hold priority and cache-busted script version",()=>{
 const html=read("../../crm/system-health/index.html");
 const script=read("../../crm/system-health/email-readback.mjs");
 assert.match(html,/email-readback\.mjs\?v=20261123-headers2/);
 assert.match(script,/Oversize headers triaged \(holds remain\)/);
 assert.match(script,/Potential delivery notice headers \(not confirmed\)/);
 assert.match(script,/Other unresolved hold reasons/);
});


test("Selectively reconciled oversized messages count only after CRM processing",async()=>{
 const {db,bound}=fixture();
 state(db,"IMAP:INBOX","1:307",0);
 state(db,"IMAP:HOLD:1:10","reconciled_oversize",1);
 state(db,"IMAP:HOLD:1:11","oversize:4000000:header_triaged_other:body_unavailable",0);
 const result=await readMailSystemSnapshot(bound,new Date("2026-11-22T06:00:00Z"));
 assert.equal(result.holds.recovered_oversize,1);
 assert.equal(result.holds.body_unavailable,1);
 assert.equal(result.holds.oversized,1);
 assert.equal(result.holds.resolved,1);
 assert.equal(result.inbound_ready,false);
 db.close();
});
