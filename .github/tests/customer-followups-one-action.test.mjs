import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {groupVerifiedCustomerActions,prepareCommunicationsGuide} from "../../crm/communications/owner-mail-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const ui=read("../../crm/communications/owner-mail-guide.mjs");
const html=read("../../crm/communications/index.html");
const css=read("../../crm/communications/owner-mail-guide.css");
const uuid="11111111-1111-4111-8111-111111111111";
const another="22222222-2222-4222-8222-222222222222";
const item=(id,kind,customer=uuid,priority=1)=>({
 id,kind,requires_owner:true,priority,customer_name:"Example Bakery",title:"Review customer work",
 href:customer?"/crm/customers/?focus_enquiry="+customer:"/crm/customers/",
 message_id:kind==="inbox"||kind==="restricted"?"message-"+id:null,when:"Date recorded"
});
test("same verified customer is one visible job, but every original action remains accessible",()=>{
 const saved=[item("message1","inbox",uuid,0),item("commitment1","follow_up",uuid,1),item("message2","inbox",uuid,0)];
 const groups=groupVerifiedCustomerActions(saved);
 assert.equal(groups.length,1);
 assert.equal(groups[0].customer_id,uuid);
 assert.equal(groups[0].actions.length,3);
 assert.equal(groups[0].additional.length,2);
 assert.equal(groups[0].primary.kind,"inbox");
});
test("unlinked messages and separate verified customers never merge",()=>{
 const groups=groupVerifiedCustomerActions([
 item("unlinked1","match",null,0),item("unlinked2","match",null,0),
 item("first","follow_up",uuid,1),item("second","follow_up",another,1)
 ]);
 assert.equal(groups.length,4);
 assert.equal(groups.filter(x=>x.customer_id===null).length,2);
});
test("restricted actions win within the same customer and cannot imply permission",()=>{
 const groups=groupVerifiedCustomerActions([
 item("scheduled","follow_up",uuid,1),
 item("blocked","restricted",uuid,0)
 ]);
 assert.equal(groups[0].primary.kind,"restricted");
 assert.match(ui,/Review restricted customer record/);
});
test("owner can open one original message or customer task directly with optional guidance",()=>{
 assert.match(ui,/openMailMessage\(primary\.message_id\)/);
 assert.match(ui,/open\.href=primary\.href/);
 assert.match(ui,/Why this action\?/);
 assert.match(ui,/groupVerifiedCustomerActions\(filtered\)/);
 assert.match(ui,/other saved item/);
 assert.match(ui,/See the full instructions and checks/);
 assert.match(html,/Next customer follow-ups/);
 const mailApp=read("../../crm/communications/mail-app.mjs");
 assert.match(html,/mail-app\.mjs\?v=20261109-mail4/);
 assert.match(mailApp,/import\("\.\/owner-mail-guide\.mjs\?v=20261031-followup-inbox1"\)/);
 assert.match(mailApp,/focus\.has\("focus_message"\)\|\|focus\.has\("focus_enquiry"\)/);
 assert.match(mailApp,/legacy\.open=true;loadOriginalTools\(\)/);
 assert.match(css,/min-height:50px/);
 assert.match(ui,/focus_message/);
 assert.match(ui,/queueMicrotask\(\(\)=>revealMessage\(\)\)/);
 const today=read("../../crm/today/work-controls.mjs");
 assert.match(today,/\/crm\/work\/\?job="\+encodeURIComponent\("mail:"\+row\.message_id\)/);
 const work=read("../../crm/work/work.mjs");
 assert.match(work,/const jobId=params\.get\("job"\)/);
 assert.match(work,/const messageId=String\(row\.message_id\|\|""\)/);
 assert.match(work,/\/crm\/communications\/\?focus_message="\+encodeURIComponent\(messageId\)/);
 assert.match(ui,/\/api\/crm\/communications\/messages\?folder=INBOX/);
 assert.match(ui,/\/api\/crm\/communications\/messages\?folder=SENT/);
 assert.doesNotMatch(ui,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
});
test("real overdue follow-ups remain read-only and mail evidence never inferred",()=>{
 const customer={id:uuid,name:"Example Bakery",status:"open",contact_preference:"email",
 email:"owner@example.invalid",next_action:"Call about bill",next_action_at:"2026-10-29 01:00:00"};
 const inbox={folder:"INBOX",last_synced_at:"2026-10-30 01:00:00",
 items:[{message_id:"msg1",enquiry_id:uuid,from_email:"owner@example.invalid",subject:"Bill question",received_at:"2026-10-29 01:00:00"}]};
 const view=prepareCommunicationsGuide({inbox,enquiries:{items:[customer]},
 sent:{folder:"SENT",items:[]},now:new Date("2026-10-30T02:00:00Z")});
 assert.equal(view.actions.length,2);
 const group=groupVerifiedCustomerActions(view.actions);
 assert.equal(group.length,1);
 assert.equal(group[0].actions.length,2);
 assert.equal(view.verifiedSentWindow,true);
 assert.match(view.explanation,/not guaranteed unanswered/);
});
