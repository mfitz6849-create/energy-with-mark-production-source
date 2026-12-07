import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../../functions/api/crm/project-milestones.ts",import.meta.url),"utf8");
test("installation and acceptance milestones never move owner Today before saving milestone",()=>{
  assert.doesNotMatch(src,/await setProjectTodayAction\(/);
  assert.match(src,/async function readProjectTodayTransition\(/);
  assert.match(src,/const todayTransition = projectTask/);
  assert.match(src,/const todayWhere = todayTransition/);
  assert.match(src,/next_action IS \? AND next_action_at IS \?/);
  assert.match(src,/INSERT OR IGNORE INTO activity_events[^\n]* SELECT \?,\?,\?/);
});
test("Today and project stages share one database transaction for each state-changing milestone",()=>{
  assert.match(src,/const statements = \[insertMilestone\];[\s\S]*?statements\.push\(updateProject\);[\s\S]*?if \(updateToday\) statements\.push\(updateToday\);[\s\S]*?await env\.DB\.batch\(statements\)/);
  assert.match(src,/await env\.DB\.batch\(\[insertMilestone, updateToday\]\)/);
  assert.match(src,/UPDATE opportunities SET stage=[^\n]*EXISTS \(SELECT 1 FROM activity_events WHERE id=\?/);
  assert.match(src,/UPDATE opportunities SET next_action=[^\n]*EXISTS \(SELECT 1 FROM activity_events WHERE id=\?/);
  assert.match(src,/Number\(results\[0\]\?\.meta\?\.changes \?\? 0\) < 1/);
});

test("derived aftercare entry needs the source installation outcome event before it can be written",()=>{
  assert.match(src,/const insertInstallationConfirmed = enterAftercare[\s\S]*?WHERE EXISTS \(SELECT 1 FROM activity_events WHERE id=\? AND enquiry_id=\?\)/);
  assert.match(src,/\.bind\(installationConfirmedId, id, record\.enquiry\.opportunity_id, titles\.installation_confirmed, installationConfirmedJson, recordedAt, eventId, id\)/);
});
