import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyMail} from "../../crm/communications/mail-priority-policy.mjs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const mark="mark@energywithmark.com.au";
const classify=(subject,from_email=mark,body_preview="",enquiry_id=null)=>
 classifyMail({subject,from_email,body_preview,enquiry_id});

test("EWM campaign research, preview and qualified outreach packets are internal, NOT priority",()=>{
 for(const subject of [
  "EWM CAMPAIGN RESEARCH V2 2f61e4b8-0c93-4d7e-9a42-3f18b",
  "EWM CAMPAIGN RESEARCH V2 7c3e5b92-6a14-4f8d-9b25-0e76",
  "EWM CAMPAIGN OUTREACH PREVIEW V2 36b58eb6-56e8-47e3",
  "EWM QUALIFIED OUTREACH V1 c92a6f41-3b75-4d08-9e26",
  "EWM_VIDEO_085 production research and assessment output"
 ]){
  const got=classify(subject,mark,'{"schema":"ewm-campaign-research-v2","batch_id":"2f61e4b8-0c93-4d7e-9a42-3f18b"}');
  assert.deepEqual({priority:got.priority,category:got.category},{priority:"other",category:"internal"},subject);
 }
});
test("Embedded EWM campaign payloads are not promoted by misleading preview keywords",()=>{
 const got=classify("Production handoff notes",mark,
 '{"schema":"ewm-campaign-research-v2","batch_id":"2f61e4b8-0c93-4d7e-9a42-3f18b"} assessment quote proposal');
 assert.equal(got.priority,"other");assert.equal(got.category,"internal");
});
test("Platform promotional mail stays in Other Mail",()=>{
 const manychat=classify("Let the flows start flowin'","newsletter@manychat.com","Grow your follower count");
 assert.equal(manychat.priority,"other");
 const platform=classify("September product updates","news@provider.example","Find the perfect solar quote for your business");
 assert.equal(platform.priority,"other");
 const notify=classify("Welcome to your account","noreply@provider.example","Get started");
 assert.equal(notify.priority,"other");
});
test("Urgent operational security and billing warnings are not suppressed with other automated mail",()=>{
 for(const subject of ["Security alert: suspicious sign-in","Payment failed for your hosting account","Account suspended after breach","Stop contacting me — opt-out request"]){
  const got=classify(subject,"noreply@provider.example");
  assert.equal(got.priority,"important",subject);
  assert.equal(got.category,"business_alert",subject);
 }
});
test("Actual customer requests and linked conversations take priority",()=>{
 assert.equal(classify("Solar quote enquiry","property.owner@example.com").priority,"important");
 assert.equal(classify("Question about battery options","owner@example.net").priority,"important");
 assert.equal(classify("Checking next steps","client@example.com","", "verified-enquiry-id").priority,"important");
});
test("An ordinary sender and a generic word inside an automated preview are NOT evidence of a priority email",()=>{
 assert.equal(classify("Hi Mark","normal.person@example.com").priority,"normal");
 assert.equal(classify("Weekly marketing report","noreply@service.example","Urgent solar proposal to increase your return").priority,"other");
 assert.equal(classify("Solar assessment marketing tips","updates@provider.example").priority,"other");
 assert.equal(classify("Fwd: Project discussion",mark).priority,"normal");
});
test("The live API uses this one policy, but preserves owner-selected message priorities",()=>{
 const api=read("functions/api/crm/communications/mailbox.ts");
 const apiImport=["import ","{classifyMail} ","from ",JSON.stringify(["..","..","..","..","crm","communications","mail-priority-policy.mjs"].join("/"))].join("");
 assert.ok(api.includes(apiImport));
 assert.ok(api.includes('const priority=override||'));
 assert.ok(api.includes('mail_category:triage.category'));
 assert.doesNotMatch(api,/const important=\/\(/);
});
test("System Reports is separated from priority and newsletters without moving provider mail",()=>{
 const ui=read("crm/communications/mail-app.mjs");
 const html=read("crm/communications/index.html");
 assert.ok(html.includes('data-mail-view="internal"'));
 assert.ok(html.includes("System Reports"));
 assert.ok(ui.includes('item.mail_category==="internal"'));
 assert.ok(ui.includes('state.view==="other"&&(item.priority!=="other"||item.mail_category==="internal")'));
 const uiImport=["import ","{classifyMail} ","from ",JSON.stringify("./mail-priority-policy.mjs")].join("");
 assert.ok(ui.includes(uiImport));
 assert.ok(ui.includes("maxPages=priorityScan?3:1"));
 assert.ok(ui.includes("importantCount>=5"));
 assert.ok(ui.includes('state.partial=true'));
 assert.ok(!ui.includes("fetch(api+\"mail-priority\",{method:\"POST\"")); // no auto-write on classification
});
