import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildOwnerDashboard,buildOwnerActionBrief} from "../../crm/owner-dashboard/owner-advice-policy.mjs";

const today={
 ordered_plan:{items:[{id:"e-1",name:"Example Bakery",action:"Review the electricity bill",priority:"urgent",reason:"Overdue customer commitment",scheduled_at:"2026-10-29T02:30:00Z"}],capped:false},
 new_enquiries_today:{count:2},active_opportunities:{count:3},
 proposals_without_recorded_acceptance:{count:1},overdue_actions:{count:1}
};
const agents={
 observed_at:"2026-10-30T00:00:00Z",agents:[{id:"business-manager"}],source_failures:[],queue_capped:false,
 queue:[
  {source:"customers",source_id:"e-1",title:"Existing customer action",priority:0,status:"suggested_not_executed"},
  {source:"assessments",source_id:"e-1",title:"Review returned assessment PDF",priority:1,status:"suggested_not_executed",detail:"Returned report awaits owner check.",href:"/crm/?focus_enquiry=e-1",approval:"owner_pdf_and_send_approval"},
  {source:"social",source_id:"batch1",title:"Review social batch",priority:3,status:"suggested_not_executed",href:"/crm/social/",approval:"owner_exact_content_approval"},
  {source:"social",source_id:"already-done",status:"completed",priority:0,href:"/crm/social/"}
 ]
};
test("one customer priority without duplication and an honest recommended order",()=>{
 const d=buildOwnerDashboard(today,agents);
 assert.equal(d.verifiedToday,true);
 assert.equal(d.verifiedAgents,true);
 assert.equal(d.actions.length,3);
 assert.equal(d.actions[0].source,"customers");
 assert.equal(d.metrics.find(x=>x.name==="Active opportunities").value,3);
 assert.match(d.actions[0].what,/Example Bakery/);
});
test("every genuine recommended task answers who what where when why how with practical next steps",()=>{
 const d=buildOwnerDashboard(today,agents);
 for(const a of d.actions){
  for(const field of ["who","what","where","when","why","evidence","next","status","href"])
   assert.ok(typeof a[field]==="string"&&a[field].length>0,field);
  assert.ok(Array.isArray(a.how)&&a.how.length>=3);
  assert.match(a.status,/not completed/i);
  assert.ok(a.href.startsWith("/crm/"));
 }
});
test("missing access never turns into fabricated empty work or zero sales",()=>{
 const d=buildOwnerDashboard(null,null);
 assert.equal(d.verifiedToday,false);
 assert.equal(d.verifiedAgents,false);
 assert.ok(d.warnings.length>=2);
 assert.ok(d.metrics.every(x=>x.value===null));
 assert.equal(d.actions.length,0);
});
test("source caps are labelled and untrusted links cannot leave allowed owner areas",()=>{
 const d=buildOwnerDashboard({...today,ordered_plan:{...today.ordered_plan,capped:true},overdue_actions:{count:50,capped:true}},
  {...agents,source_failures:["integrations"],queue_capped:true});
 assert.equal(d.metrics.find(x=>x.name==="Overdue customer actions").capped,true);
 assert.ok(d.warnings.some(x=>x.includes("more customer work")));
 assert.ok(d.warnings.some(x=>x.includes("integrations")));
 const unsafe=buildOwnerActionBrief({id:"a",source:"website",title:"Check activity",href:"javascript:alert(1)",priority:4});
 assert.equal(unsafe.href,"/crm/");
});
test("only existing CRM routes and guided HTML; no new write path, no false provider claim",()=>{
 const html=readFileSync(new URL("../../crm/index.html",import.meta.url),"utf8");
 const script=readFileSync(new URL("../../crm/owner-dashboard/owner-dashboard.mjs",import.meta.url),"utf8");
 const policy=readFileSync(new URL("../../crm/owner-dashboard/owner-advice-policy.mjs",import.meta.url),"utf8");
 assert.match(html,/<h1 class="owner-heading">My Business Today<\/h1>/);
 assert.match(html,/id="owner-detailed-work"/);
 assert.match(html,/id="crm-list"/);
 assert.match(script,/\/api\/crm\/today-summary/);
 assert.match(script,/\/api\/crm\/agent-operations/);
 assert.match(script,/\/api\/crm\/assessment-activation/);
 assert.match(script,/replaceChildren/);
 assert.doesNotMatch(script,/method\s*:\s*["'](?:POST|PATCH|DELETE|PUT)["']/);
 assert.doesNotMatch(policy,/fetch\s*\(|INSERT INTO|UPDATE\s+\w+\s+SET/i);
});

test("specialist research and system diagnostics do not masquerade as an owner deadline or action",()=>{
 const src={
  observed_at:"2026-10-30T00:00:00Z",agents:[{id:"business-manager"}],source_failures:[],
  queue:[
   {source:"integrations",source_id:"google-calendar",status:"suggested_not_executed",priority:1,title:"Check connection",due_at:"2026-10-20T00:00:00Z",href:"/crm/",approval:"credential_and_provider_confirmation"},
   {source:"prospects",source_id:"p-1",status:"suggested_not_executed",priority:4,title:"Qualify research",due_at:"2026-10-17T00:00:00Z",href:"/crm/acquisition/",approval:"marketing_lawful_basis_check"}
  ]
 };
 const view=buildOwnerDashboard(null,src);
 assert.equal(view.ownerActions.length,0);
 assert.equal(view.specialistActions.length,2);
 assert.ok(view.specialistActions.every(x=>x.due_at===null));
 assert.ok(view.specialistActions.every(x=>x.when.includes("no appointment or deadline was inferred")));
});
test("saved customer due dates remain real and approval briefs include specific decisions",()=>{
 const view=buildOwnerDashboard(today,agents);
 assert.equal(view.ownerActions[0].responsibility,"owner");
 assert.match(view.ownerActions[0].when,/Oct 2026/);
 const approval=view.ownerActions.find(x=>x.source==="assessments");
 assert.match(approval.decision.question,/assessment/i);
 assert.equal(approval.decision.options.length,3);
 const specialist=buildOwnerActionBrief({id:"x",source:"knowledge",title:"Source check",href:"/crm/library/"});
 assert.equal(specialist.responsibility,"specialist");
 assert.equal(specialist.decision,null);
});
test("plain-language homepage separates owner decisions from specialist work",()=>{
 const html=readFileSync(new URL("../../crm/index.html",import.meta.url),"utf8");
 const script=readFileSync(new URL("../../crm/owner-dashboard/owner-dashboard.mjs",import.meta.url),"utf8");
 assert.match(html,/id="owner-specialist-work"/);
 assert.match(html,/Other actions I need to take/);
 assert.match(script,/renderSpecialists\(view\)/);
 assert.match(script,/view\.ownerActions/);
 assert.match(script,/task\.decision\.recommendation/);
 assert.doesNotMatch(script,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
});

test("each owner and specialist work brief has preparation questions and an evidence-based finish line",()=>{
 const d=buildOwnerDashboard(today,agents);
 for(const item of d.actions){
  assert.ok(Array.isArray(item.questions)&&item.questions.length>0,item.source);
  assert.ok(typeof item.doneWhen==="string"&&item.doneWhen.length>30);
 }
 assert.match(d.ownerActions[0].doneWhen,/recorded/);
 const pdf=d.ownerActions.find(x=>x.source==="assessments");
 assert.ok(pdf.questions.some(x=>x.includes("ten-year")||x.includes("savings")));
 const sent=buildOwnerActionBrief({id:"l",source:"assessments",approval:"provider_delivery_confirmation",title:"Check Sent"});
 assert.ok(sent.questions.some(x=>x.includes("Sent-folder")));
});
