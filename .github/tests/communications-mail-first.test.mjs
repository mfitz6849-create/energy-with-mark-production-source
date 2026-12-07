import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prepareCommunicationsGuide} from "../../crm/communications/owner-mail-policy.mjs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Communications loads one Today-style mail application, not follow-up cards",()=>{
 const html=read("crm/communications/index.html");
 for(const id of ["mail-message-list","mail-reader","mail-editor","mail-compose-form","mail-priority-change","mail-legacy-tools"])
  assert.ok(html.includes('id="'+id+'"'),id);
 for(const view of ["priority","inbox","other","sent","drafts"])assert.ok(html.includes('data-mail-view="'+view+'"'),view);
 assert.ok(html.indexOf('id="mail-message-list"')<html.indexOf('id="owner-mail-guide"'));
 assert.ok(html.includes('/crm/shared/owner-ui.css'));
 assert.ok(!/<script defer src="\/communications\.js/.test(html),"Legacy tools must not load on every inbox open.");
});
test("New mailbox uses live Lark provider paging, never customer-only cached Sent",()=>{
 const api=read("functions/api/crm/communications/mailbox.ts");
 for(const term of ["requireOwner","getLarkAccessToken","page_token","has_more","batch_get","plain_text_full","metadata","DRAFTS","SENT","INBOX","lark_mail_triage","review_decision"])
  assert.ok(api.includes(term),term);
 assert.doesNotMatch(api,/INSERT INTO lark_mail_messages|UPDATE lark_mail_messages|INSERT INTO people|INSERT INTO enquiries/);
 const frontend=read("crm/communications/mail-app.mjs");
 for(const term of ['manual-mail','mail-priority','readJson','Load older messages','loadMail({append:true})','window.confirm','state.source'])
  assert.ok(frontend.includes(term)||read("crm/communications/index.html").includes(term),term);
 assert.doesNotMatch(frontend,/\.innerHTML\s*=/);
});
test("Live Lark Inbox lists 20 max and batch_get never exceeds Lark's documented cap",()=>{
 const api=read("functions/api/crm/communications/mailbox.ts");
 const frontend=read("crm/communications/mail-app.mjs");
 const page=read("crm/communications/index.html");
 assert.ok(api.includes('listUrl.searchParams.set("page_size","20")'));
 assert.ok(api.includes('.slice(0,20)'));
 assert.match(api,/batch_get/);
 assert.match(api,/diagnostic:code/);
 assert.ok(page.includes('mail-app.mjs?v=20261109-mail4'));
 assert.match(frontend,/cached_snapshot/);
 assert.ok(frontend.includes('messages?folder='));
 assert.match(frontend,/Saved CRM snapshot only/);
 assert.ok(!api.includes('listUrl.searchParams.set("page_size","25")'));
});
test("Owner triage saves separate display priority, preserves original Lark messages",()=>{
 const api=read("functions/api/crm/communications/mail-priority.ts");
 const sql=read("migrations/0033_mailbox_triage_owner_mail.sql");
 assert.match(api,/requireOwner/);assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/owner/);assert.match(api,/mail_unchanged:true/);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS lark_mail_triage/);
 assert.doesNotMatch(api,/fetch\(|mail\/v1|DELETE FROM lark_mail_messages|UPDATE lark_mail_messages/);
});
test("Manual mail is exact-message approval with idempotent Lark audit, not a backdoor to outreach",()=>{
 const api=read("functions/api/crm/communications/manual-mail.ts");
 for(const term of ["request_id","confirmed","relationship_confirmed","business_correspondence",
  "contact_consent","contact_preference","do_not_contact","acquisition_prospects","lark_manual_mail_attempts",
  "INSERT OR IGNORE","getLarkAccessToken","withApprovedEmailSignature","accepted_by_lark","uncertain",
  "lark_"+'','drafting','draft_saved'])
  assert.ok(api.includes(term),term);
 assert.match(api,/30 attempts in 24 hours/);
 assert.doesNotMatch(api,/UPDATE acquisition_prospects|INSERT INTO acquisition_prospects|UPDATE acquisition_campaigns|mailbox-autopilot/);
});
test("Unlinked automated mail does not create a fictitious customer action",()=>{
 const c={id:"11111111-1111-4111-8111-111111111111",name:"Test Customer",email:"test@example.com",contact_preference:"email",
  next_action:"Call",next_action_at:"2026-11-01 12:00:00",status:"open"};
 const inbox={folder:"INBOX",last_synced_at:"2026-11-09 00:00:00",items:[
  {message_id:"n1",subject:"Welcome to Provider",from_email:"noreply@provider.example",enquiry_id:null,received_at:"2026-11-09 00:00:00"},
  {message_id:"n2",subject:"Customer question",from_email:"test@example.com",enquiry_id:c.id,received_at:"2026-11-09 00:00:00"},
  {message_id:"n3",subject:"Newsletter",from_email:"newsletter@example.com",enquiry_id:null,review_decision:"not_required",received_at:"2026-11-09 00:00:00"}
 ]};
 const g=prepareCommunicationsGuide({inbox,enquiries:{items:[c]},sent:{folder:"SENT",items:[]},now:new Date("2026-11-09T04:00:00Z")});
 assert.equal(g.inbox_count,3);
 assert.equal(g.actions.filter(x=>x.message_id).length,1);
 assert.equal(g.actions.find(x=>x.message_id)?.message_id,"n2");
 assert.ok(g.actions.some(x=>x.kind==="follow_up"),"Existing genuine customer commitment is retained.");
});
