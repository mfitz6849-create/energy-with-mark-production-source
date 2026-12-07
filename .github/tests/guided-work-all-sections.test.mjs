import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {EWM_SECTIONS,OWNER_SOURCES,guidedWorkHref,guideForJob,sectionForJob,safeWorkflowTarget,ownerReportedCompletionAllowed} from "../../crm/work/work-policy.mjs";
test("all twelve approved sections have one guided work model",()=>{
 assert.deepEqual(EWM_SECTIONS.map(x=>x.id),Array.from({length:12},(_,i)=>i+1));
 assert.equal(OWNER_SOURCES.length,11);
 for(const section of EWM_SECTIONS) {
  assert.ok(section.label.length>=15);
  assert.ok(section.owner.length>=12);
 }
});
test("all owner job types use scoped, non-PII, exact saved identifiers",()=>{
 for(const source of OWNER_SOURCES) {
  const job={id:"agent:example-123",source,title:"Check evidence"};
  assert.equal(guidedWorkHref(job),"/crm/work/?job=agent%3Aexample-123");
  assert.ok(sectionForJob(source)>=1&&sectionForJob(source)<=12);
  assert.ok(guideForJob(job).instructions.length>40);
 }
 assert.equal(guidedWorkHref({id:"x",source:"unknown"}),null);
 assert.equal(guidedWorkHref({id:"\nBAD",source:"mail"}),null);
});
test("untrusted task links cannot redirect away from approved internal sections",()=>{
 assert.equal(safeWorkflowTarget({source:"proposals",href:"https://bad.example"}),"/crm/proposals/");
 assert.equal(safeWorkflowTarget({source:"mail",href:"javascript:alert(1)"}),"/crm/communications/");
 assert.equal(safeWorkflowTarget({source:"social",href:"/crm/social/#view=review"}),"/crm/social/#view=review");
});
test("the guided work page uses existing authenticated evidence and no fabricated completion",async()=>{
 const [js,html]=await Promise.all([
  readFile(new URL("../../crm/work/work.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm/work/index.html",import.meta.url),"utf8")]);
 assert.match(js,/collectOwnerWork/);
 assert.match(js,/\/api\/crm\/today-summary/);
 assert.match(js,/\/api\/crm\/agent-operations/);
 assert.match(js,/\/api\/crm\/communications\/messages/);
 assert.match(js,/\/api\/crm\/social-one-click-review/);
 assert.match(js,/\/api\/crm\/enquiries\?focus_enquiry=/);
 assert.match(js,/\/api\/crm\/enquiries/);
 assert.match(js,/\/api\/crm\/social-one-click-review/);
 assert.match(js,/copy_bundle_sha256/);
 assert.match(js,/review_decision/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|innerHTML/);
 assert.match(html,/Back to Today/);
});

test("externally verifiable tasks cannot be completed by an unverified owner note",()=>{
 for(const title of [
  "Send assessment to customer","Upload assessment PDF","Book consultation",
  "Confirm installation completion","Publish social media post",
  "Approve formal proposal","Record commission payment","Schedule follow-up email"
 ])assert.equal(ownerReportedCompletionAllowed(title),false,title);
 assert.equal(ownerReportedCompletionAllowed("Call the customer to discuss their questions"),true);
 assert.equal(ownerReportedCompletionAllowed("Review customer's request and record advice"),true);
});
test("Today exposes a guided next job and My Business links to useful CRM sections",async()=>{
 const [today,business,todayJs,native,crm]=await Promise.all([
  readFile(new URL("../../crm/today/index.html",import.meta.url),"utf8"),
  readFile(new URL("../../crm/business/index.html",import.meta.url),"utf8"),
  readFile(new URL("../../crm/today/whole-day-view.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm/today/native-agent-today.mjs",import.meta.url),"utf8"),
  readFile(new URL("../../crm.js",import.meta.url),"utf8")
 ]);
 assert.match(today,/href="\/crm\/work\/\?next=1"/);
 assert.match(today,/href="\/crm\/business\/">My Business<\/a>/);
 for(const destination of ["/crm/acquisition/","/crm/social/","/crm/customers/","/crm/proposals/","/crm/work/?section=7"])
  assert.ok(business.includes('href="'+destination+'"'),destination);
 assert.match(todayJs,/guidedWorkHref\(job\)/);
 assert.match(native,/\/crm\/work\/\?native_id=/);
 assert.match(crm,/reviewNow\.href="\/crm\/job\/\?enquiry="/);
});
test("social-media single-job approval requires actual source evidence and explicit click",async()=>{
 const js=await readFile(new URL("../../crm/work/work.mjs",import.meta.url),"utf8");
 assert.match(js,/x\.owner_action_available===true&&x\.hosted&&x\.production_preflight_complete===true/);
 assert.match(js,/socialReviewAction\(item,"owner_approved"/);
 assert.match(js,/saved\.status!==expected/);
 assert.match(js,/There are no finished posts needing a new approval\. Existing approvals and scheduled posts remain unchanged\./);
 assert.match(js,/No completion was recorded|Nothing has been marked complete/);
});
