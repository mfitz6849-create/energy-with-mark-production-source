import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const api=read("../../functions/api/crm/national-research-sync.ts");
const view=read("../../crm/acquisition/national-staged-import.mjs");
test("newer research readback is authenticated D1 count, not deployment or manifest count",()=>{
 assert.match(api,/requireOwner\(request,env\)/);
 assert.match(api,/WHERE created_by=\?/);
 assert.match(api,/ewm-scheduled-research-delta-only/);
 assert.match(api,/incremental_research_intake:\{observed_saved_records:Number\(newResearch\?\.saved\|\|0\)/);
 assert.match(api,/last_saved_record_at:newResearch\?\.latest\|\|null/);
 assert.match(api,/still_research_only:Number\(newResearch\?\.research_only\|\|0\)/);
});
test("existing Run108 readback and distinction from marketing clearance remain visible",()=>{
 assert.match(api,/staged_total:619/);
 assert.match(api,/scheduled_research_intake:/);
 assert.match(view,/Newer research saved by the scheduled job/);
 assert.match(view,/None of these counts establishes legal send clearance/);
 assert.match(view,/data\.incremental_research_intake\.observed_saved_records/);
});
