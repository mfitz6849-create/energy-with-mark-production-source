import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Today shows native bookings without treating CRM as a publishing approval gate",()=>{
 const html=read("crm/today/index.html"),view=read("crm/today/social-production-status.mjs");
 assert.match(html,/id="social-production-pulse"/);
 assert.match(html,/id="social-production-status"/);
 assert.match(html,/social-production-status\.mjs/);
 assert.match(html,/href="\/crm\/social\/"/);
 assert.match(view,/social-production-manager/);
 assert.match(view,/social-native-receipts/);
 assert.match(view,/direct native publishing does not require CRM approval|Direct native publishing does not require CRM approval/);
 assert.match(view,/not independently verified|publication not independently verified|not a live platform poll/);
 assert.match(view,/Existing platform schedules are unaffected/);
 assert.doesNotMatch(view,/No newly finished post is awaiting your approval/);
 assert.doesNotMatch(view,/\bmethod\s*:\s*["'](?:POST|PATCH|PUT|DELETE)["']/);
 assert.doesNotMatch(view,/sendEmail|approvePost|schedulePost|publishPost/);
});
test("v2 media release requires exact immutable owner approval AND real private media receipt",()=>{
 const page=read("functions/api/social-video-media/[filename].ts");
 assert.match(page,/batchApproved\(env,digest,sourceId\)/);
 assert.match(page,/SELECT transfer_id FROM ewm_internal_transfer_receipts/);
 assert.match(page,/state='verified_private'/);
 assert.match(page,/sha256\(bytes\)!==digest/);
 assert.match(page,/getStudioVisualHold\(digest,sourceId\)/);
 assert.match(page,/if\(!approved\)return notFound\(\)/);
 assert.doesNotMatch(page,/await batchApproved\(env,digest,sourceId\)\s*;\s*return/);
});
