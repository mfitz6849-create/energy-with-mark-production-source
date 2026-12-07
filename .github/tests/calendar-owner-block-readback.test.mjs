import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";

test("live owner Calendar availability fails closed on incomplete private blocked time",async()=>{
 const live=await readFile(new URL("../../functions/api/crm/calendar/availability.ts",import.meta.url),"utf8");
 assert.match(live,/owner_unavailability_blocks/);
 assert.match(live,/LIMIT 101/);
 assert.match(live,/!Array\.isArray\(rows\.results\) \|\| rows\.results\.length > 100/);
 assert.match(live,/json\(\{ error: "private_blocks_truncated" \}, 503\)/);
 assert.match(live,/\.bind\(owner\.email,/);
 assert.match(live,/\.\.\.providerBusy, \.\.\.privateBusy/);
});
test("both Today and customer slot availability include private owner blocks",async()=>{
 const [today,helper]=await Promise.all([
  readFile(new URL("../../functions/api/crm/calendar/events.ts",import.meta.url),"utf8"),
  readFile(new URL("../../functions/api/crm/calendar/_consultations.js",import.meta.url),"utf8")
 ]);
 assert.match(today,/private_blocks_truncated/);
 assert.match(today,/owner_unavailability_blocks/);
 assert.match(helper,/crmOwnerPrivateBusy/);
 assert.match(helper,/calendar_private_blocks_unavailable/);
 assert.match(helper,/\.\.\.providerBusy,\.\.\.privateBusy/);
 assert.match(helper,/getCalendarAccessToken\(env\);/);
 assert.match(helper,/getCalendarAccessToken\(env, \{ requireWrite: true \}\)/);
 assert.match(helper,/sendUpdates=none/);
});
