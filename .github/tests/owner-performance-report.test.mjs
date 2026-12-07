import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {businessPerformanceView} from "../../crm/performance/performance-policy.mjs";
import {summarizeCommissionRows} from "../../functions/business-performance-policy.mjs";

const base={
 source:"owner_authenticated_production_D1_read_only",observed_at:"2026-10-30T01:00:00Z",
 weekly_enquiries:[{count:1},{count:2},{count:1},{count:4}],
 totals:{enquiries:25,active_opportunities:8},
 pipeline:{proposal_versions_sent:4,proposal_versions_accepted:2,proposal_versions_installation_completed:1},
 commission:summarizeCommissionRows([{commission_status:"received",commission_amount_aud:"450.00"},{commission_status:"expected",commission_amount_aud:"250.00"}])
};
const today={overdue_actions:{count:2,capped:false},proposals_without_recorded_acceptance:{count:1,capped:false}};
const assessment={counts:{sent_confirmed:2,returned:3},delivery_available:true,truncated:false};
test("owner performance only displays figures from checked protected sources",()=>{
 const view=businessPerformanceView(base,today,assessment);
 assert.equal(view.verified,true);
 assert.equal(view.weekly.length,4);
 assert.equal(view.cards[0].value,8);
 assert.equal(view.cards[1].value,8);
 assert.equal(view.pipeline.length,3);
 assert.match(view.trust_note,/not independently verify/);
});
test("missing business sources are unavailable, not fabricated zero sales or cash",()=>{
 const view=businessPerformanceView(null,null,null);
 assert.equal(view.verified,false);
 assert.ok(view.cards.every(x=>x.value===null));
 assert.equal(view.revenue,null);
 assert.ok(view.issues.length>=3);
});
test("commission tracks latest owner statuses and distinguishes expected from received, not bank proof",()=>{
 const v=summarizeCommissionRows([
  {commission_status:"received",commission_amount_aud:"400.00"},
  {commission_status:"received",commission_amount_aud:"50.50"},
  {commission_status:"expected",commission_amount_aud:"249.25"},
  {commission_status:"unknown",commission_amount_aud:null}
 ]);
 assert.equal(v.owner_reported_received_aud,450.50);
 assert.equal(v.owner_reported_expected_aud,249.25);
 assert.equal(v.received_versions,2);
 assert.equal(v.reconciled_versions,4);
 assert.equal(v.owner_reported_only,true);
 assert.equal(summarizeCommissionRows([{commission_status:"received",commission_amount_aud:"invalid"}]).owner_reported_received_aud,null);
});
test("overlarge commission source cannot silently produce incomplete income figures",()=>{
 const v=summarizeCommissionRows(Array.from({length:1001},()=>({commission_status:"received",commission_amount_aud:"50.00"})));
 assert.equal(v.available,false);
 assert.equal(v.truncated,true);
 assert.equal(v.owner_reported_received_aud,null);
});
test("urgent commitments outrank proposals and no deadline is fabricated",()=>{
 const view=businessPerformanceView(base,today,assessment);
 assert.equal(view.recommendations[0].id,"overdue");
 assert.equal(view.recommendations[1].id,"proposals");
 assert.ok(view.recommendations.every(x=>x.when.includes("No appointment has been booked")));
 assert.ok(view.recommendations.every(x=>x.how.length>=4));
});
test("capped customer and assessment lists are labelled as partial",()=>{
 const view=businessPerformanceView(base,{
  overdue_actions:{count:50,capped:true},proposals_without_recorded_acceptance:{count:50,capped:true}
 },{...assessment,truncated:true});
 assert.ok(view.cards[2].capped);
 assert.ok(view.cards[3].capped);
 assert.ok(view.issues.some(x=>x.includes("limited to 50")));
 assert.ok(view.issues.some(x=>x.includes("latest 200")));
});
test("growth narrative avoids dividing by zero",()=>{
 const view=businessPerformanceView({...base,weekly_enquiries:[{count:0},{count:1},{count:0},{count:4}]},today,assessment);
 assert.match(view.trend,/percentage growth claim would be misleading/);
});
test("released page is owner-only, read-only and retains navigation to customer workflows",()=>{
 const page=readFileSync(new URL("../../crm/performance/index.html",import.meta.url),"utf8");
 const client=readFileSync(new URL("../../crm/performance/performance.mjs",import.meta.url),"utf8");
 const api=readFileSync(new URL("../../functions/api/crm/business-performance.ts",import.meta.url),"utf8");
 const home=readFileSync(new URL("../../crm/index.html",import.meta.url),"utf8");
 assert.match(page,/href="\/crm\/performance\/" aria-current="page"/);
 assert.match(page,/id="perf-enquiry-chart"/);
 assert.match(page,/id="perf-income-cards"/);
 assert.match(client,/\/api\/crm\/business-performance/);
 assert.match(client,/credentials:"same-origin"/);
 assert.doesNotMatch(client,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
 assert.match(api,/requireOwner/);
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/COUNT\(DISTINCT CASE/);
 assert.match(api,/ROW_NUMBER\(\) OVER/);
 assert.doesNotMatch(api,/onRequestPost/);
 assert.match(home,/href="\/crm\/performance\/"/);
});
