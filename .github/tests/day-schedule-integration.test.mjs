import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildDailyWorkPlan } from "../../crm/daily-plan-policy.mjs";
import { buildDailyHandover } from "../../crm/daily-handover-policy.mjs";

test("preserved daily scheduling policy protects lunch and ignores calendar details", () => {
  const plan = buildDailyWorkPlan({
    day: "2026-10-28", now: new Date("2026-10-27T22:30:00Z"),
    busy: [{start:"2026-10-27T22:30:00Z",end:"2026-10-27T23:00:00Z",summary:"Personal details never returned"}],
    items: [{id:"e1",name:"Customer",reference:"E-1",action:"Review bill",priority:"urgent"}],
  });
  assert.equal(plan.error, undefined);
  assert.equal(plan.blocks.filter(b => b.type === "lunch").length, 1);
  assert.equal(plan.blocks.some(b => JSON.stringify(b).includes("Personal details")), false);
  assert.equal(plan.blocks.filter(b => b.type === "task").length, 1);
});
test("handover does not confuse owner-reported outcomes with delivered communications", () => {
  const handover = buildDailyHandover({
    day:"2026-10-28", recorded_activity_today: {items: [
      {label:"Owner-reported task result recorded"},
      {label:"Assessment delivery accepted by the mail provider"}
    ]},actions_due_today:{count:1},overdue_actions:{count:0},
    actions_due_tomorrow:{count:2},ordered_plan:{items:[]}
  }, new Date("2026-10-28T02:00:00Z"));
  assert.equal(handover.ownerReportedResults,1);
  assert.equal(handover.tomorrow,2);
});
test("existing owner workspace is wired to verified Today and Calendar busy service only", async () => {
  const ui = await readFile(new URL("../../crm/day-schedule.mjs",import.meta.url),"utf8");
  const html = await readFile(new URL("../../crm/index.html",import.meta.url),"utf8");
  assert.match(html,/id="owner-workday-plan"/);
  assert.match(html,/src="\/crm\/day-schedule.mjs/);
  assert.match(ui,/verifiedJSON\("\/api\/crm\/today-summary"\)/);
  assert.match(ui,/verifiedJSON\("\/api\/crm\/calendar\/availability\?"/);
  assert.match(ui,/buildDailyWorkPlan/);
  assert.match(ui,/buildDailyHandover/);
  assert.doesNotMatch(ui,/method:\s*"(?:POST|PATCH|DELETE|PUT)"|sendUpdates|\/communications\/send/);
});
