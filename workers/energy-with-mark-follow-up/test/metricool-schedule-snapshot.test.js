import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {privateSocialSchedule,privateSocialTest} from "../../../.github/tests/private-social-schedule-audit.mjs";
const METRICOOL_SCHEDULED_SNAPSHOT=privateSocialSchedule?.metricool;

privateSocialTest(test,"connected provider readback records all 29 distinct pending automated schedules",()=>{
 const items=METRICOOL_SCHEDULED_SNAPSHOT.records;
 assert.match(METRICOOL_SCHEDULED_SNAPSHOT.brand_id,/^\d+$/); // exact original archive bytes are verified before testing
 assert.equal(items.length,29);
 assert.equal(new Set(items.map(x=>x.id)).size,29);
 assert.ok(items.every(x=>x.state==="PENDING"&&x.auto_publish&&x.media_count===1));
 assert.deepEqual(Object.fromEntries(["facebook","instagram","tiktok","youtube"].map(n=>
  [n,items.filter(x=>x.network===n).length])),{
  facebook:8,instagram:8,tiktok:6,youtube:7
 });
 assert.equal(items.filter(x=>x.source_id).length,8);
 assert.equal(items.filter(x=>!x.source_id).length,21);
});

test("CRM displays provider-only posts without implying internal creative verification or publication",async()=>{
 const source=await readFile(new URL("../../../functions/api/crm/social-publishing-results.ts",import.meta.url),"utf8");
 const renderer=await readFile(new URL("../../../crm/social/published-results.mjs",import.meta.url),"utf8");
 assert.match(source,/source_association:catalogLinked/);
 assert.match(source,/provider_only_unlinked_source/);
 assert.match(source,/scheduled_provider_count:scheduled\.length/);
 assert.match(source,/publication_verified:false/);
 assert.match(source,/live_provider_check:false/);
 assert.match(source,/requireOwner/);
 assert.match(renderer,/scheduled_last_verified_at/);
 assert.match(renderer,/sorted\.slice\(0,5\)/);
 assert.match(renderer,/See other /);
 assert.match(renderer,/Pending at last Metricool check/);
 assert.doesNotMatch(renderer,/createScheduledPost|deleteScheduledPost|publishPost\(/);
});
