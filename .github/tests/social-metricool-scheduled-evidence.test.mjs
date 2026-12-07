import {privateStudioCatalogues,privateStudioTest,originalStudioSource,privateStudioBucket} from "./private-studio-catalogue-audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {privateSocialSchedule,privateSocialTest} from "./private-social-schedule-audit.mjs";
const METRICOOL_SCHEDULED_SNAPSHOT=privateSocialSchedule?.metricool;
const {STUDIO_PLATFORM_CAPTION_BUNDLES}=privateStudioCatalogues?.["studio-platform-caption-catalog"]?.values||{};
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

privateSocialTest(test,"29 exact distinct live Metricool-saved scheduled posts, none marked published",()=>{
 const records=METRICOOL_SCHEDULED_SNAPSHOT.records;
 assert.equal(records.length,29);
 assert.equal(new Set(records.map(x=>x.id)).size,29);
 assert.equal(new Set(records.map(x=>x.network+"|"+x.date_time)).size,29);
 assert.ok(records.every(x=>x.state==="PENDING"&&x.auto_publish===true&&x.media_count===1));
 assert.deepEqual(Object.fromEntries(["facebook","instagram","tiktok","youtube"].map(n=>
  [n,records.filter(x=>x.network===n).length])),
  {facebook:8,instagram:8,tiktok:6,youtube:7});
 assert.ok(records.every(x=>/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d$/.test(x.date_time)));
});

test("previously verified 8 catalog-linked videos are preserved, other 21 stay clearly unlinked",{skip:!privateStudioCatalogues||!privateSocialSchedule?"Both private evidence archives required":false},()=>{
 const entries=METRICOOL_SCHEDULED_SNAPSHOT.records;
 const linked=entries.filter(x=>x.source_id),unlinked=entries.filter(x=>!x.source_id);
 assert.equal(linked.length,8);
 assert.equal(unlinked.length,21);
 assert.ok(linked.every(x=>STUDIO_PLATFORM_CAPTION_BUNDLES.some(b=>
  b.source_id===x.source_id&&b.posts?.[x.network])));
 assert.ok(unlinked.every(x=>typeof x.provider_caption_excerpt==="string"&&x.provider_caption_excerpt.length>6));
});

test("owner-only dashboard counts provider pending rows without claiming publication or altering posts",()=>{
 const s=read("../../functions/api/crm/social-publishing-results.ts");
 assert.match(s,/scheduled_provider_count:scheduled\.length/);
 assert.match(s,/scheduled_by_platform:scheduledByPlatform/);
 assert.match(s,/scheduled_provider_only_unlinked_count:unlinkedProviderSchedules/);
 assert.match(s,/matched_internal_catalog/);
 assert.match(s,/provider_only_unlinked_source/);
 assert.match(s,/publication_verified:false/);
 assert.match(s,/live_provider_check:false/);
 assert.match(s,/requireOwner/);
 assert.doesNotMatch(s,/onRequestPost|createScheduledPost\(|publishPost\(/);
});

test("social owner screen shows updated evidence, five next posts and a simple remainder list",()=>{
 const screen=read("../../crm/social/published-results.mjs");
 const page=read("../../crm/social/index.html");
 assert.match(screen,/scheduled_last_verified_at/);
 assert.match(screen,/scheduled_by_platform/);
 assert.match(screen,/sorted\.slice\(0,5\)/);
 assert.match(screen,/See other /);
 assert.match(screen,/provider_only_unlinked_source/);
 assert.match(screen,/Pending at last Metricool check/);
 assert.match(page,/published-results\.mjs\?v=20261106-historical-planner1/);
 assert.doesNotMatch(screen,/planner on 1 November 2026/);
 assert.doesNotMatch(screen,/Approved video/);
 assert.doesNotMatch(screen,/createScheduledPost|publishPost\(/);
});
