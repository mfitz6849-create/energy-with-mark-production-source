import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {routeApprovedPostItems,METRICOOL_FREE_MONTHLY_POSTS} from "../../functions/social-publishing-route-policy.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("publishing calendar appears in single owner interface, no automatic social posting",()=>{
 const html=read("../../crm/social/index.html"),ui=read("../../crm/social/publishing-calendar.mjs");
 for(const id of ["ewm-publishing-calendar","ewm-publishing-calendar-status","ewm-publishing-calendar-list",
  "ewm-publishing-run","ewm-publishing-copy"])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/publishing-calendar\.mjs\?v=20261102-nov-full1/);
 assert.match(ui,/approvedMetricoolHandoff\(order\)/);
 assert.match(ui,/navigator\.clipboard\.writeText\(prompt\)/);
 assert.match(ui,/get.*work_order|\?work_order=/);
 assert.match(ui,/Chrome direct — Work required/);
 assert.match(ui,/Metricool — live quota check first/);
 assert.match(ui,/actual_remaining_quota:"NOV_2026_FULL_OTHER_MONTHS_UNVERIFIED"/);
 assert.match(ui,/Do not schedule the same platform twice/);
 assert.match(ui,/platform-by-platform report/);
 assert.doesNotMatch(ui,/createScheduledPost\(|sendScheduledPostForReview\(|method:"POST"|publishPost\(/);
});
test("planner and browser handoff do not count cross-posting as one quota item",()=>{
 const items=Array.from({length:21},(_,i)=>({
  action_key:(i+1).toString(16).padStart(64,"0"),platform:["facebook","instagram","youtube","tiktok"][i%4],
  item_id:"post-"+i,batch_id:"batch-"+i,account_id:"connected",asset_url:"https://energywithmark.com.au/media",
  publish_at:new Date(Date.parse("2026-11-02T01:00:00Z")+i*86400000).toISOString()
 }));
 const plan=routeApprovedPostItems(items,{now:new Date("2026-11-01T00:00:00Z")});
 assert.equal(METRICOOL_FREE_MONTHLY_POSTS,20);
 assert.equal(plan.counts.metricool_check,18);
 assert.equal(plan.counts.chrome_direct_candidate,3);
 assert.equal(plan.actual_metricool_usage_verified,false);
});
