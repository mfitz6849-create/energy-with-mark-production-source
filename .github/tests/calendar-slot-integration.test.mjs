import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { suggestCalendarSlots, isCalendarSlotWithinOwnerHours } from "../../crm/calendar-slot-policy.mjs";

test("candidate appointment slots exclude owner busy blocks and protected lunch", () => {
  const busy = [{ start: "2026-10-28T22:00:00.000Z", end: "2026-10-28T22:30:00.000Z" }];
  const slots = suggestCalendarSlots({
    start: "2026-10-28T21:30:00.000Z", end: "2026-10-29T06:00:00.000Z",
    now: new Date("2026-10-28T21:30:00.000Z"), busy, durationMinutes: 30,
  });
  assert.ok(slots.length > 0);
  assert.ok(slots.every(s => isCalendarSlotWithinOwnerHours(s.start,s.end)));
  assert.ok(slots.every(s => !(Date.parse(s.start) < Date.parse(busy[0].end) && Date.parse(s.end) > Date.parse(busy[0].start))));
  assert.equal(isCalendarSlotWithinOwnerHours("2026-10-29T01:00:00.000Z","2026-10-29T01:30:00.000Z"), false);
  assert.equal(isCalendarSlotWithinOwnerHours("2026-10-31T22:00:00.000Z","2026-10-31T22:30:00.000Z"), false);
});

test("operator view reads merged unavailable periods and never writes an appointment", async () => {
  const script = await readFile(new URL("../../crm.js",import.meta.url),"utf8");
  const page = await readFile(new URL("../../crm/index.html",import.meta.url),"utf8");
  assert.match(script,/suggestCalendarSlots/);
  assert.match(script,/\/crm\/calendar-slot-policy\.mjs/);
  assert.match(page,/id="calendar-duration"/);
  assert.match(script,/no Calendar event is created/);
  assert.doesNotMatch(script.slice(script.indexOf("async function checkCalendarAvailability()"),script.indexOf("\n}\n",script.indexOf("async function checkCalendarAvailability()"))),/method: "(?:POST|PATCH|DELETE)"/);
});
