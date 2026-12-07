import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("daily workday plan can open an old owner record outside the normal list",()=>{
 const code=readFileSync(new URL("../../crm/day-schedule.mjs",import.meta.url),"utf8");
 assert.match(code,/link\.href = "\/crm\/\?focus_enquiry=" \+ encodeURIComponent\(block\.id\)/);
 assert.match(code,/buildDailyWorkPlan/);
 assert.match(code,/\/api\/crm\/calendar\/availability/);
 assert.doesNotMatch(code,/fetch\([^)]*(?:calendar\/events|gmail\/send)/i);
});
