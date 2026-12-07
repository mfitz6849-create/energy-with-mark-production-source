import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {melbourneDateKey,formatMelbourneDateTime,BUSINESS_TIME_ZONE} from "../../functions/melbourne-time.mjs";
import {melbourneDateKey as browserDay} from "../../crm/shared/melbourne-time.mjs";
import {melbourneDayBounds} from "../../functions/api/crm/today-summary-policy.mjs";

test("business clock is Australia/Melbourne across midnight in summer and winter",()=>{
 assert.equal(BUSINESS_TIME_ZONE,"Australia/Melbourne");
 for(const day of [melbourneDateKey,browserDay]){
  assert.equal(day(new Date("2026-11-11T12:59:59.000Z")),"2026-11-11");
  assert.equal(day(new Date("2026-11-11T13:00:00.000Z")),"2026-11-12");
  assert.equal(day(new Date("2026-07-11T13:59:59.000Z")),"2026-07-11");
  assert.equal(day(new Date("2026-07-11T14:00:00.000Z")),"2026-07-12");
 }
 assert.match(formatMelbourneDateTime("2026-11-17T22:30:00.000Z"),/18 Nov 2026.*9:30/);
});
test("Melbourne local days have correct 23/25-hour DST transitions",()=>{
 const spring=melbourneDayBounds(new Date("2026-10-04T03:00:00Z"));
 const autumn=melbourneDayBounds(new Date("2026-04-05T03:00:00Z"));
 assert.equal(spring.day,"2026-10-04");
 assert.equal(autumn.day,"2026-04-05");
 assert.equal((Date.parse(spring.end)-Date.parse(spring.start))/3600000,23);
 assert.equal((Date.parse(autumn.end)-Date.parse(autumn.start))/3600000,25);
});
test("CRM/worker business-day decisions use Melbourne, not raw UTC date",()=>{
 const check=(path,expected)=>assert.match(readFileSync(new URL(path,import.meta.url),"utf8"),expected);
 check("../../functions/social-content-policy.mjs",/const today = melbourneDateKey\(\)/);
 check("../../functions/studio-complete-image-post.mjs",/brand\.checked_at>melbourneDateKey\(now\)/);
 check("../../functions/api/crm/proposal-lifecycle-policy.mjs",/validUntil < melbourneDateKey\(\)/);
 check("../../functions/api/crm/proposal-lifecycle-policy.mjs",/Date\.parse\(melbourneDayBounds\(new Date\(validUntil/);
 check("../../functions/api/analytics.ts",/const eventDay = melbourneDateKey\(\)/);
 check("../../functions/detailed-model.ts",/const installed = date \|\| melbourneDateKey\(\)/);
 check("../../workers/energy-with-mark-follow-up/src/index.js",/row\.valid_until <= melbourneDateKey\(now\)/);
 check("../../workers/energy-with-mark-follow-up/src/native-agents.js",/melbourneDateKey\(now\)/);
 check("../../crm/acquisition/national-research-bridge.mjs",/melbourneDateKey\(now\)/);
});
test("owner-facing displayed times never rely on browser zone in key pages",()=>{
 const check=(path,expected)=>assert.match(readFileSync(new URL(path,import.meta.url),"utf8"),expected);
 check("../../crm/communications/mail-app.mjs",/timeStyle:"short",timeZone:"Australia\/Melbourne"/);
 check("../../crm/proposals/proposals.js",/new Date\(message.received_at\)\.toLocaleString\("en-AU",\{timeZone:"Australia\/Melbourne"\}\)/);
 check("../../crm/social/published-results.mjs",/new Date\(p\.confirmed_date\+"T12:00:00Z"\)/);
 check("../../assets/energy-snapshot-pdf.js",/timeZone: "Australia\/Melbourne"/);
 check("../../functions/api/crm/social-publishing-results.ts",/timezone:"Australia\/Melbourne"/);
});
