import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prepareCommunicationsGuide} from "../../crm/communications/owner-mail-policy.mjs";

const customer={
 id:"11111111-1111-4111-8111-111111111111",name:"Example Bakery",
 email:"owner@bakery.example",contact_preference:"email",
 do_not_contact:0,identity_review_required:0,status:"open",
 next_action:"Call about electricity bill",next_action_at:"2026-10-29 02:00:00"
};
const inbox={
 folder:"INBOX",last_synced_at:"2026-10-30 01:00:00",
 items:[{message_id:"Lark-1",subject:"Electricity bill enquiry",
  from_email:"owner@bakery.example",from_name:"Example Bakery",
  enquiry_id:customer.id,received_at:"2026-10-29 12:00:00"}]
};
const sent={folder:"SENT",items:[]};
const now=new Date("2026-10-30T02:00:00Z");
const guide=(overrides={})=>prepareCommunicationsGuide({
 inbox,enquiries:{items:[customer]},sent,now,...overrides
});
test("saved Inbox messages call for review, not a fabricated unanswered or delivered claim",()=>{
 const g=guide();
 assert.equal(g.inbox_count,1);
 assert.equal(g.sent_count,0);
 assert.equal(g.actions.filter(x=>x.kind==="inbox").length,1);
 assert.match(g.actions[0].why,/need checking/i);
 assert.match(g.explanation,/not guaranteed unanswered/);
 assert.match(g.actions[0].when,/not establish a promised reply deadline/);
 assert.equal(g.actions[0].reply_supported,true);
});
test("who what where when why and exact steps exist on each recommended owner action",()=>{
 const g=guide();
 for(const item of g.actions){
  for(const key of ["who","what","where","when","why","done_when","evidence","href"])
   assert.ok(typeof item[key]==="string"&&item[key].length>4,key);
  assert.ok(item.questions.length>=3);
  assert.ok(item.how.length>=4);
  assert.equal(item.requires_owner,true);
  assert.match(item.href,/^\/crm\/customers\//);
 }
});
test("unverified sender, wrong preferred channel or existing contact hold never produces a reply suggestion",()=>{
 const hold=guide({enquiries:{items:[{...customer,do_not_contact:1}]}});
 assert.equal(hold.actions.find(x=>x.message_id).reply_supported,false);
 const phone=guide({enquiries:{items:[{...customer,contact_preference:"phone"}]}});
 assert.equal(phone.actions.find(x=>x.message_id).reply_supported,false);
 const unmatched=guide({enquiries:{items:[{...customer,id:"22222222-2222-4222-8222-222222222222"}]}});
 assert.equal(unmatched.actions.find(x=>x.message_id).kind,"match");
 assert.equal(unmatched.actions.find(x=>x.message_id).reply_supported,false);
});
test("only genuine overdue/due saved customer actions enter the follow-up list",()=>{
 const g=guide();
 assert.ok(g.actions.some(x=>x.kind==="follow_up"));
 const future=guide({enquiries:{items:[{...customer,next_action_at:"2026-11-18 02:00:00"}]}});
 assert.equal(future.actions.filter(x=>x.kind==="follow_up").length,0);
 const noDate=guide({enquiries:{items:[{...customer,next_action_at:null}]}});
 assert.equal(noDate.actions.filter(x=>x.kind==="follow_up").length,0);
});
test("missing, stale and capped sources are marked unavailable or partial rather than zero work",()=>{
 const unknown=prepareCommunicationsGuide({now});
 assert.equal(unknown.inbox_count,null);
 assert.equal(unknown.sent_count,null);
 assert.equal(unknown.actions.length,0);
 assert.equal(unknown.warnings.length>=3,true);
 const stale=guide({inbox:{...inbox,last_synced_at:"2026-10-25 00:00:00"}});
 assert.ok(stale.warnings.some(x=>x.includes("older than 48 hours")));
 const capped=guide({inbox:{...inbox,items:Array.from({length:20},(_,i)=>({...inbox.items[0],message_id:"Lark-"+i}))}});
 assert.ok(capped.warnings.some(x=>x.includes("latest 20 Inbox")));
});
test("owner guided interface preserves original Inbox, draft and send controls but cannot send itself",()=>{
 const page=readFileSync(new URL("../../crm/communications/index.html",import.meta.url),"utf8");
 const client=readFileSync(new URL("../../crm/communications/owner-mail-guide.mjs",import.meta.url),"utf8");
 const original=readFileSync(new URL("../../communications.js",import.meta.url),"utf8");
 const customerPage=readFileSync(new URL("../../crm/customers/guide/index.html",import.meta.url),"utf8");
 assert.match(page,/id="owner-mail-guide"/);
 assert.match(page,/id="owner-mail-workspace"/);
 assert.match(page,/id="inbox-items"/);
 assert.match(page,/id="draft-form"/);
 assert.match(page,/id="send-email"/);
 assert.match(client,/\/api\/crm\/communications\/messages\?folder=INBOX/);
 assert.match(client,/\/api\/crm\/communications\/messages\?folder=SENT/);
 assert.match(client,/credentials:"same-origin"/);
 assert.doesNotMatch(client,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
 assert.match(original,/ewm:mail-inbox-rendered/);
 assert.match(customerPage,/id="customer-communications"/);
});
