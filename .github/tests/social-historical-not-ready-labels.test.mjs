import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const lib=readFileSync(new URL("../../crm/library/index.html",import.meta.url),"utf8");
const libJS=readFileSync(new URL("../../crm/library/library.js",import.meta.url),"utf8");
const review=readFileSync(new URL("../../crm/social/published-results.mjs",import.meta.url),"utf8");
const social=readFileSync(new URL("../../crm/social/index.html",import.meta.url),"utf8");
import {privateSocialSchedule,privateSocialTest} from "./private-social-schedule-audit.mjs";

test("older source references remain searchable but are no longer an owner-approval page",()=>{
 assert.match(lib,/Find older files and research/);
 assert.match(lib,/Older research notes \(September 2026\)/);
 assert.match(lib,/source reference/i);
 assert.match(lib,/href="\/crm\/social\/#view=files"/);
 assert.match(lib,/id="library-media-archive"/);
 assert.doesNotMatch(lib,/<h2>Current production source packs<\/h2>/);
 assert.doesNotMatch(lib,/src="\/crm\/library\/library\.js/);
 // Original specialist manifest decoder and history remain in source control.
 assert.match(libJS,/Historical source reference only/);
});
test("Metricool provider evidence remains preserved but is plainly historical",()=>{
 assert.match(readFileSync(new URL("../../functions/api/crm/social-publishing-results.ts",import.meta.url),"utf8"),/await loadPrivateSocialSchedule\(env\.EWM_MEDIA\)/);
 assert.match(review,/Historical Metricool schedule snapshot/);
 assert.match(review,/NOT the live planner/);
 assert.match(review,/Open current Metricool planner/);
 assert.match(review,/current status requires a live planner check/);
 assert.match(social,/published-results\.mjs\?v=20261106-historical-planner1/);
 assert.doesNotMatch(review,/Last connected planner readback:/);
});

privateSocialTest(test,"Original provider observation date is retained exactly",()=>{assert.equal(privateSocialSchedule.metricool.observed_at,"2026-11-02T06:29:44+11:00");});
