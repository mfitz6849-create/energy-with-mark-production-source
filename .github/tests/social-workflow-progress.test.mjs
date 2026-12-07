import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("owner social page shows distinct received, ready, approved, scheduled and published states",()=>{
 const html=read("../../crm/social/index.html");
 const ui=read("../../crm/social/workflow-status.mjs");
 assert.match(html,/id="ewm-social-flow"/);
 for(const step of ["Received","Ready for approval","Approved","Scheduled","Published"])assert.ok(ui.includes(step),step);
 for(const url of ["/api/crm/internal-transfer-status","/api/crm/social-one-click-review",
  "/api/crm/social-workspace","/api/crm/social-publishing-results"])assert.ok(ui.includes(url),url);
 assert.match(ui,/live\.scheduled_provider_confirmed/);
 assert.match(ui,/live\.scheduled_reported_unverified/);
 assert.match(ui,/Not a live platform poll/);
 assert.match(ui,/live_provider_check===false/);
 assert.match(ui,/everReported/);
 assert.doesNotMatch(ui,/method:\s*["']POST|createScheduledPost|publishPost\(/);
});
