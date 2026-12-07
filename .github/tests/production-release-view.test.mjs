import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const ui=readFileSync(new URL("../../crm/release/index.html", import.meta.url),"utf8");
const code=readFileSync(new URL("../../crm/release/evidence-view.mjs", import.meta.url),"utf8");
test("owner release evidence is centered on canonical Production and all 12 approved sections",()=>{
 assert.match(ui,/Production operating evidence/);
 assert.match(ui,/190 owner-approved workflows/);
 assert.match(ui,/id="release-sections"/);
 assert.match(ui,/id="release-journey"/);
 assert.match(code,/canonicalHost="energywithmark\.com\.au"/);
 assert.match(code,/sectionNames=\[/);
 assert.match(code,/12 — Complete integration and operational acceptance/);
 assert.doesNotMatch(ui,/Integration PR #111|Preview Stage 3C/);
});
test("read-only observations use signed owner routes and never award false operational status",()=>{
 for(const path of ["/api/crm/release-evidence","/api/crm/production-release-preflight","/api/crm/assessment-activation","/api/crm/integrations"]) assert.ok(code.includes(path),path);
 assert.match(code,/method:"GET"/);
 assert.match(code,/credentials:"same-origin"/);
 assert.match(code,/cache:"no-store"/);
 assert.match(code,/Promise\.allSettled/);
 assert.match(code,/post_migration_checks_clear_release_tests_pending/);
 assert.doesNotMatch(code,/method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);
 assert.doesNotMatch(code,/innerHTML\s*=/);
 assert.match(code,/No 190-workflow Operational certification/);
});
