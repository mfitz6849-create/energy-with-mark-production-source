import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validDay,followingWorkday,melbourneDay,decisionForClose,interpretLifecycle} from "../../functions/customer-lifecycle-policy.mjs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Three month later follow-up remains a future date and resurfaces at the Melbourne business-day boundary",()=>{
 const now=new Date("2026-11-08T23:00:00Z"); // 9 Nov 10am Melbourne
 assert.equal(melbourneDay(now),"2026-11-09");
 const decision=decisionForClose("follow_up_later","2027-02-09","Customer asked me to call again in three months.",now);
 assert.equal(decision.status,"follow_up_later");
 assert.equal(decision.agreed_day,"2027-02-09");
 assert.equal(decision.followup_day,"2027-02-09");
 assert.equal(decision.owner_action_required,true);
 assert.equal(followingWorkday("2027-02-06"),"2027-02-08");
 assert.equal(followingWorkday("2027-02-07"),"2027-02-08");
 assert.equal(followingWorkday("2027-02-08"),"2027-02-08");
});
test("Customer cannot be paused without an actual future follow-up date",()=>{
 const now=new Date("2026-11-08T23:00:00Z");
 for(const invalid of ["","2026-11-09","2026-11-08","2027-02-30","not-a-date"])
  assert.ok(decisionForClose("follow_up_later",invalid,"",now).error,invalid);
 assert.ok(decisionForClose("unknown_reason",null,"",now).error);
 assert.ok(decisionForClose("follow_up_later","2027-02-09","X".repeat(1001),now).error);
});
test("Closed without date, opted out, and successful completion do not automatically create future contact jobs",()=>{
 const closed=decisionForClose("not_ready_no_date",null,"Interested but no date was agreed.");
 assert.equal(closed.status,"closed");
 assert.equal(closed.followup_day,null);
 assert.equal(closed.owner_action_required,false);
 const optedOut=decisionForClose("do_not_contact",null,"Asked for no further contact.");
 assert.equal(optedOut.status,"do_not_contact");
 assert.equal(optedOut.owner_action_required,false);
 const finished=decisionForClose("completed",null,"Assessment finished.");
 assert.equal(finished.status,"closed");
});
test("Lifecycle interpreter keeps original evidence and never treats a malformed saved status as Active",()=>{
 const original={id:"lifecycle-event-1",occurred_at:"2026-11-09T02:00:00Z",
  details_json:JSON.stringify(decisionForClose("follow_up_later","2027-02-09","Remind me."))};
 const got=interpretLifecycle(original);
 assert.equal(got.event_id,"lifecycle-event-1");
 assert.equal(got.status,"follow_up_later");
 assert.equal(got.followup_day,"2027-02-09");
 assert.equal(interpretLifecycle(null).status,"active");
 assert.equal(interpretLifecycle({...original,details_json:"no-json"}).status,"unverified");
});
test("Server action uses owner-only origin protection and immutable history, never deletes or re-opens consent",()=>{
 const api=read("functions/api/crm/customer-lifecycle.ts");
 assert.match(api,/requireOwner/);assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/customer_relationship_events/);
 assert.match(api,/expected_event_id/);
 assert.match(api,/\["active","follow_up_later"\]\.includes\(current\.status\)/);
 assert.match(api,/do_not_contact=1/);
 assert.match(api,/UPDATE acquisition_prospects/);
 assert.match(api,/contact_suppressed=1/);
 assert.match(api,/Reopening never|reopening never|reopening.*restrictions|reopening.*permission/i);
 assert.doesNotMatch(api,/\bDELETE FROM\b|\bDROP TABLE\b|method:"POST".*outbound|INSERT INTO owner/);
});
test("Today reads the saved follow-up, suppresses old closed opportunity jobs, and links to the same customer",()=>{
 const api=read("functions/api/crm/customer-followups.ts");
 const today=read("crm/today/daily-planner.mjs");
 assert.match(api,/suppressed_opportunity_ids/);
 assert.match(api,/interpretLifecycle/);
 assert.match(api,/status!=="follow_up_later"/);
 assert.match(api,/followup_day<=today/);
 assert.match(api,/contact_hold/);
 assert.match(api,/opportunity_ids/);
 assert.match(today,/read\("\/api\/crm\/customer-followups"\)/);
 assert.match(today,/hiddenOpportunities/);
 assert.match(today,/customer_followup/);
 assert.match(today,/followupJob\(item/);
 assert.match(today,/\["customer_followup","campaign_management"\]\.includes\(j\.source\)\?j\.href/);
 assert.match(today,/href:item\.href,due_at:asIso\(item\.followup_day/);
 assert.match(today,/Review contact restriction before any customer contact/);
 assert.doesNotMatch(today,/\.sendSms\(|\.sendEmail\(|INSERT INTO customer_relationship_events/);
});
test("Customers has the same simple page, full search, explicit status choices, reopen and history",()=>{
 const page=read("crm/customer/index.html"),client=read("crm/customer/customer-lifecycle.mjs");
 const list=read("crm/customers/index.html"),directory=read("functions/api/crm/customers-directory.ts");
 assert.match(page,/id="customer-lifecycle-toggle"/);
 assert.match(page,/id="customer-reopen"/);
 assert.match(page,/id="customer-lifecycle-form"/);
 assert.match(page,/value="follow_up_later"/);
 assert.match(page,/id="customer-followup-date"/);
 assert.match(client,/expected_event_id/);
 assert.match(client,/action:"close"/);
 assert.match(client,/action:"reopen"/);
 assert.match(client,/refresh\(\)/);
 for(const opt of ['value="follow_up_later"','value="closed"','value="active"','value="all"'])assert.ok(list.includes(opt));
 assert.match(directory,/customer_relationship_events lifecycle/);
 assert.match(directory,/mode==="priority"/);
 assert.match(directory,/statusExpr/);
 assert.match(directory,/if\(!q\)/);
 assert.match(read("crm/customer/customer-record.mjs"),/loadCustomerLifecycle\(customerId\)/);
});
