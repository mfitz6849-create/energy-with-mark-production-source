import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");

test("Operational Assurance appears in System Health, separate from My Business",()=>{
 const html=read("crm/system-health/index.html");
 const business=read("crm/business/index.html");
 const client=read("crm/business/operational-assurance.mjs");
 assert.match(html,/id="ewm-operational-assurance"/);
 assert.doesNotMatch(business,/id="ewm-operational-assurance"/);
 assert.match(html,/id="ewm-assurance-status"/);
 assert.match(html,/id="ewm-assurance-details"/);
 assert.match(html,/id="ewm-assurance-refresh"/);
 assert.match(html,/operational-assurance\.mjs\?v=20261110-signed-in-route-check1/);
 assert.match(client,/fetch\("\/api\/crm\/operational-assurance"/);
 assert.match(client,/0? of 12 routes reachable|good\+" of 12 routes reachable/);
 assert.match(client,/No customer, assessment, email or publishing workflow has been independently certified/);
 assert.match(client,/advice_only/);
 assert.match(client,/method:"POST"/);
 assert.match(client,/checkSignedInPage/);
 assert.match(html,/id="ewm-assurance-check-routes"/);
 assert.match(html,/id="ewm-assurance-route-progress"/);
});
test("Assurance readback is owner-authenticated, R2-only and never implies 190 certified workflows",()=>{
 const api=read("functions/api/crm/operational-assurance.ts");
 assert.match(api,/isOwnerApplicationHost/);
 assert.match(api,/requireOwner/);
 assert.match(api,/env\.EWM_MEDIA\.get/);
 assert.match(api,/operational-assurance\/v1\/latest\.json/);
 assert.match(api,/certification:"not_measured_by_http_monitor"/);
 assert.match(api,/stale\?"stale":data\.status/);
 assert.doesNotMatch(api,/env\.DB\.prepare/);
});
test("Worker uses exactly existing fifteen-minute Cron and one hourly independent assurance run",()=>{
 const index=read("workers/energy-with-mark-follow-up/src/index.js");
 const config=JSON.parse(read("workers/energy-with-mark-follow-up/wrangler.jsonc"));
 assert.deepEqual(config.triggers.crons,["*/15 * * * *"]);
 assert.equal(config.ai.binding,"AI");
 assert.equal(config.vars.EWM_ASSURANCE_AI_ENABLED,"true");
 assert.match(index,/if\(isAssuranceSlot\(_event\)\)ctx\.waitUntil/);
 assert.match(index,/runHourlyOperationalAssurance\(env,new Date\(_event\.scheduledTime\)\)/);
 assert.match(index,/const actualWork=scheduledSync\(env\)/);
 assert.match(index,/ctx\.waitUntil\(actualWork\)/);
});