import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildProjectGuide,proposalVersions} from "../../crm/proposals/project-guide-policy.mjs";

const enquiryId="11111111-1111-4111-8111-111111111111";
const pkg={opensolar_project_id:"OpenSolar-001",proposal_version:"V1"};
const ready={enquiry_id:enquiryId,current_assessment:{request_id:"confirmed-source"},evidence:[],readiness:{status:"ready_for_proposal",reasons:[]}};
const ev=(action,extra={})=>({...pkg,action,recorded_at:"2026-10-29 10:00:00",...extra});
const get=(life,ms,extra={})=>buildProjectGuide(ready,{contact_permitted:true,lifecycle:life},{ok:true,bill_storage_consent:true,milestones:ms},{now:new Date("2026-10-30T00:00:00Z"),...extra});
test("proposal stages only advance when exact source records are added",()=>{
 const life=[],milestones=[];
 assert.equal(get(life,milestones).stage,"draft");
 life.push(ev("draft_saved"));
 assert.equal(get(life,milestones).stage,"approval");
 assert.doesNotMatch(get(life,milestones).who,/review already recorded/);
 life.push(ev("installer_review_recorded"));
 assert.equal(get(life,milestones).stage,"approval");
 life.push(ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-11-30"}));
 assert.equal(get(life,milestones).stage,"delivery");
 life.push(ev("sent_confirmed"));
 assert.equal(get(life,milestones).stage,"decision");
 milestones.push(ev("customer_acceptance_recorded"));
 assert.equal(get(life,milestones).stage,"confirmation");
 milestones.push(ev("class_a_project_confirmed"));
 assert.equal(get(life,milestones).stage,"sharing");
 milestones.push(ev("customer_handover_share_authorized_recorded"));
 assert.equal(get(life,milestones).stage,"handover");
 milestones.push(ev("installer_handover_filed"));
 assert.equal(get(life,milestones).stage,"installation_date");
 milestones.push(ev("installation_date_recorded"));
 assert.equal(get(life,milestones).stage,"installation");
 milestones.push(ev("installation_outcome_confirmed",{outcome:"completed"}));
 assert.equal(get(life,milestones).stage,"payment");
 milestones.push(ev("final_customer_payment_reconciled"));
 assert.equal(get(life,milestones).stage,"commission");
 milestones.push(ev("commission_payment_reconciled",{commission_status:"expected"}));
 assert.equal(get(life,milestones).stage,"care");
 milestones.push(ev("aftercare_owner_review_task_recorded"));
 assert.equal(get(life,milestones).stage,"final");
 assert.equal(get(life,milestones).progress.filter(x=>x.confirmed).length,7);
});
test("permission blocks customer contact, unknown sources never become zero",()=>{
 assert.equal(buildProjectGuide(null,{lifecycle:[]},{milestones:[]}).verified,false);
 assert.equal(buildProjectGuide(ready,{contact_permitted:false,lifecycle:[]},{milestones:[]}).stage,"hold");
 const r=get([],[]);
 assert.equal(r.progress.find(x=>x.key==="proposal").confirmed,false);
 assert.match(r.when,/No customer appointment or due date is inferred/);
 assert.match(r.finished_when,/recorded/);
});
test("approved but expired proposal is never eligible for a delivery recommendation",()=>{
 const life=[ev("draft_saved"),ev("installer_review_recorded"),
  ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-10-01"})];
 assert.equal(get(life,[]).stage,"expired");
 assert.doesNotMatch(get(life,[]).how.join(" "),/Send now/i);
});
test("one OpenSolar version cannot borrow another version's acceptance or sent confirmation",()=>{
 const version2={opensolar_project_id:pkg.opensolar_project_id,proposal_version:"V2"};
 const life=[ev("draft_saved"),ev("installer_review_recorded"),ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-11-30"}),ev("sent_confirmed"),
  {...version2,action:"draft_saved",recorded_at:"2026-10-30 01:00:00"}];
 const ms=[ev("customer_acceptance_recorded"),ev("class_a_project_confirmed")];
 const versions=proposalVersions(life,ms);
 assert.equal(versions.length,2);
 const second=get(life,ms,{selectedKey:JSON.stringify([pkg.opensolar_project_id,"V2"])});
 assert.equal(second.stage,"approval");
 assert.equal(second.evidence.owner_authorized,false);
 assert.equal(second.evidence.proposal_sent_confirmed,false);
 assert.equal(second.evidence.customer_acceptance_recorded,false);
 const first=get(life,ms,{selectedKey:JSON.stringify([pkg.opensolar_project_id,"V1"])});
 assert.equal(first.stage,"sharing");
});
test("unresolved installer issue precedes normal payment or aftercare",()=>{
 const life=[ev("draft_saved"),ev("installer_review_recorded"),ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-11-30"}),ev("sent_confirmed")];
 const ms=[ev("customer_acceptance_recorded"),ev("class_a_project_confirmed"),ev("installer_issue_referred",{id:"issue-1"})];
 assert.equal(get(life,ms).stage,"issue");
 assert.equal(get(life,[...ms,ev("project_exception_resolved",{resolves_event_id:"issue-1"})]).stage,"sharing");
});
test("owner advice never suggests new file sharing without current bill-storage consent",()=>{
 const life=[ev("draft_saved"),ev("installer_review_recorded"),ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-11-30"}),ev("sent_confirmed")];
 const ms=[ev("customer_acceptance_recorded"),ev("class_a_project_confirmed"),ev("customer_handover_share_authorized_recorded")];
 const blocked=buildProjectGuide(ready,{contact_permitted:true,lifecycle:life},{ok:true,bill_storage_consent:false,milestones:ms},{now:new Date("2026-10-30T00:00:00Z")});
 assert.equal(blocked.stage,"sharing");
 assert.equal(blocked.evidence.bill_storage_consent,false);
 const allowed=buildProjectGuide(ready,{contact_permitted:true,lifecycle:life},{ok:true,bill_storage_consent:true,milestones:ms},{now:new Date("2026-10-30T00:00:00Z")});
 assert.equal(allowed.stage,"handover");
});
test("owner interface links to the exact proposal and preserves original guarded forms",()=>{
 const html=readFileSync(new URL("../../crm/proposals/index.html",import.meta.url),"utf8");
 const guide=readFileSync(new URL("../../crm/proposals/owner-project-guide.mjs",import.meta.url),"utf8");
 const orig=readFileSync(new URL("../../crm/proposals/proposals.js",import.meta.url),"utf8");
 const customer=readFileSync(new URL("../../crm/customers/customer-guide.mjs",import.meta.url),"utf8");
 const policy=readFileSync(new URL("../../crm/proposals/project-guide-policy.mjs",import.meta.url),"utf8");
 assert.match(html,/id="owner-project-guide"/);
 assert.match(html,/id="proposal-workspace-tools"/);
 assert.match(html,/id="proposal-enquiry"/);
 assert.match(html,/id="proposal-version-form"/);
 assert.match(html,/id="project-milestone-form"/);
 assert.match(guide,/\/api\/crm\/proposal-readiness/);
 assert.match(guide,/\/api\/crm\/proposal-lifecycle/);
 assert.match(guide,/\/api\/crm\/project-milestones/);
 assert.match(guide,/credentials:"same-origin"/);
 assert.doesNotMatch(guide,/method\s*:\s*["'](?:POST|PATCH|DELETE|PUT)["']/);
 assert.match(orig,/ewm:proposal-enquiry-selected/);
 assert.match(customer,/g\.proposal_href/);
 assert.doesNotMatch(policy,/fetch\(|UPDATE\s+\w+\s+SET|INSERT\s+INTO/i);
});

test("Delivery validity follows Melbourne midnight in summer and winter; invalid calendar dates fail closed",()=>{
 for(const [date,valid,expired] of [
 ["2026-11-30","2026-11-30T12:59:59.999Z","2026-11-30T13:00:00Z"],
 ["2026-07-31","2026-07-31T13:59:59.999Z","2026-07-31T14:00:00Z"]]){
  const life=[ev("draft_saved"),ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:date})];
  assert.equal(get(life,[],{now:new Date(valid)}).stage,"delivery");
  assert.equal(get(life,[],{now:new Date(expired)}).stage,"expired");
 }
 const life=[ev("draft_saved"),ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-11-31"})];
 assert.equal(get(life,[],{now:new Date("2026-11-01T00:00:00Z")}).stage,"expired");
});
test("Post-contract no-issue observations are exact-version status, not engineering confirmation",()=>{
 const life=[ev("draft_saved"),ev("ready_to_send",{owner_authorized_delivery:true,proposal_document_id:"doc",valid_until:"2026-11-30"}),ev("sent_confirmed")];
 const milestones=[ev("customer_acceptance_recorded")];
 const inspect=class_a_statuses=>buildProjectGuide(ready,{contact_permitted:true,lifecycle:life},{ok:true,bill_storage_consent:true,milestones,class_a_statuses},{now:new Date("2026-10-30T00:00:00Z")});
 const status={internal_project_ref:pkg.opensolar_project_id,proposal_version:"V1",class_a_status:"no_issue_reported"};
 assert.equal(inspect([{...status,proposal_version:"V2"}]).stage,"confirmation");
 assert.equal(inspect([status]).stage,"sharing");
 assert.equal(inspect([status]).evidence.class_a_confirmation_recorded,false);
 assert.equal(inspect([{...status,class_a_status:"issue_reported"}]).stage,"issue");
});
