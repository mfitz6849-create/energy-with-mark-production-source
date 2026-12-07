import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("owner readiness page shows read-only release status without writing or triggering migrations",async()=>{
 const html=await readFile(new URL("../../crm/setup/index.html",import.meta.url),"utf8");
 const js=await readFile(new URL("../../crm/setup/production-release.js",import.meta.url),"utf8");
 assert.match(html,/id="production-release-report"/);
 assert.match(html,/id="production-release-refresh"/);
 assert.match(html,/src="\/crm\/setup\/production-release\.js(?:\?v=[a-z0-9-]+)?"/);
 for(const value of ["history_missing","history_diverged","migrations_pending","history_observed_not_certified"]){
  assert.ok(js.includes(value));
 }
 assert.ok(js.includes('credentials:"same-origin"'));
 assert.ok(js.includes('cache:"no-store"'));
 assert.ok(js.includes('reportRisk.textContent="Record safety check needed'));
 assert.ok(js.includes("document.createElement(\"li\")"));
 assert.doesNotMatch(js,/method\s*:\s*["'](?:POST|PUT|DELETE|PATCH)["']/i);
 assert.doesNotMatch(js,/innerHTML\s*=/);
 assert.doesNotMatch(js,/section2-migrate|section2-adopt-baseline|fetch\([^)]*\/api\/crm\/.*send/);
});
