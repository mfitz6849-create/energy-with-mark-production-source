import assert from "node:assert/strict";
import test from "node:test";
import { listConsultationSlots, validateConsultationSlot, OWNER_CALENDAR_TIME_ZONE } from "../../functions/consultation-scheduling.ts";

test("consultation options are future Melbourne business-hour weekdays and skip busy intervals", () => {
  const now = Date.parse("2026-10-26T23:30:00.000Z"); // Tuesday morning in Melbourne.
  const busy = [{ start: "2026-10-27T22:50:00.000Z", end: "2026-10-27T23:20:00.000Z" }];
  const slots = listConsultationSlots(now, busy, 6);
  assert.equal(slots.length, 6);
  assert.ok(slots.every(slot => slot.time_zone === OWNER_CALENDAR_TIME_ZONE));
  assert.equal(slots.some(slot => slot.start === "2026-10-27T23:00:00.000Z"), false);
  for (const slot of slots) {
    const local = new Intl.DateTimeFormat("en-AU", { timeZone: OWNER_CALENDAR_TIME_ZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(slot.start));
    assert.match(local, /^(Mon|Tue|Wed|Thu|Fri)\s+(10:00|13:00|15:00)$/);
    assert.equal(Date.parse(slot.end) - Date.parse(slot.start), 45 * 60_000);
    assert.equal(validateConsultationSlot(slot).slot_id, slot.slot_id);
  }
});

test("Melbourne consultation slots retain the correct wall time across the daylight-saving boundary", () => {
  const now = Date.parse("2026-04-04T00:30:00.000Z"); // Saturday morning; DST ends Sunday in Melbourne.
  const slots = listConsultationSlots(now, [], 1);
  assert.equal(slots.length, 1);
  const local = new Intl.DateTimeFormat("en-AU", { timeZone: OWNER_CALENDAR_TIME_ZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(slots[0].start));
  assert.equal(local, "Mon 10:00");
  assert.equal(slots[0].start, "2026-04-06T00:00:00.000Z");
});

test("slot validation rejects altered duration, identity and timezone", () => {
  const valid = { slot_id: "2026-10-27T23:00:00.000Z", start: "2026-10-27T23:00:00.000Z", end: "2026-10-28T00:00:00.000Z", time_zone: OWNER_CALENDAR_TIME_ZONE };
  assert.equal(validateConsultationSlot(valid), null);
  assert.equal(validateConsultationSlot({ ...valid, end: "2026-10-27T23:45:00.000Z" }).slot_id, valid.slot_id);
  assert.equal(validateConsultationSlot({ ...valid, time_zone: "UTC" }), null);
  assert.equal(validateConsultationSlot({ ...valid, slot_id: "other" }), null);
});

