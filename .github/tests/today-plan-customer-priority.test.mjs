import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildTodayPlan } from "../../crm/today-plan-policy.mjs";

const today=new Date("2026-10-30T00:00:00Z");
const base={id:"e1",name:"Example",status:"new",stage:"lead",next_action:"Review enquiry",next_action_at:"2026-11-02T00:00:00Z"};
test("overdue customer commitment is more urgent than fresh new enquiry",()=>{
 const items=[
  {...base,id:"new",next_action_at:"2026-11-02T00:00:00Z"},
  {...base,id:"overdue",next_action_at:"2026-10-20T00:00:00Z"},
  {...base,id:"due",status:"contacted",next_action:"Call customer",next_action_at:"2026-10-30T01:00:00Z"}
 ];
 const plan=buildTodayPlan(items,today);
 assert.equal(plan[0].id,"overdue");
 assert.equal(plan[0].label,"Overdue");
 assert.equal(plan[1].id,"due");
 assert.equal(plan[1].label,"Due today");
 assert.equal(plan[2].id,"new");
});
test("closed, declined and completed opportunities stay out of Today regardless of customer status",()=>{
 const items=[
  {...base,id:"complete",stage:"complete"},
  {...base,id:"declined",status:"declined"},
  {...base,id:"closed",stage:"closed"},
  {...base,id:"active"}
 ];
 const plan=buildTodayPlan(items,today);
 assert.deepEqual(plan.map(x=>x.id),["active"]);
});
test("original CRM Today count follows the same finished-stage exclusion",()=>{
 const js=readFileSync(new URL("../../crm.js",import.meta.url),"utf8");
 assert.match(js,/const finished = new Set\(\["closed", "closed_not_proceeding", "declined", "complete"\]\)/);
 assert.match(js,/!finished\.has\(String\(item\.stage \|\| ""\)\.toLowerCase\(\)\)/);
});
