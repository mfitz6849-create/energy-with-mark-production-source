import test from "node:test";
import assert from "node:assert/strict";
import { melbourneTodayRange, summarizeCalendarEvents } from "../../../functions/calendar-events-policy.mjs";

test("Melbourne event window follows the local calendar day", () => {
  const range = melbourneTodayRange(new Date("2026-10-27T02:00:00.000Z"));
  assert.equal(range.date, "2026-10-27");
  assert.equal(range.start, "2026-10-26T13:00:00.000Z");
  assert.equal(range.end, "2026-10-27T13:00:00.000Z");
});

test("Calendar summary removes titles and guest details and skips cancelled or tentative events", () => {
  const events = summarizeCalendarEvents([
    { summary: "Energy With Mark consultation — EWM-123", start: { dateTime: "2026-10-27T02:00:00Z" }, end: { dateTime: "2026-10-27T02:30:00Z" }, attendees: [{ email: "customer@example.com" }] },
    { summary: "Private family appointment", eventType: "outOfOffice", start: { date: "2026-10-27" }, end: { date: "2026-10-28" } },
    { summary: "Cancelled", status: "cancelled", start: { dateTime: "2026-10-27T03:00:00Z" }, end: { dateTime: "2026-10-27T03:30:00Z" } },
    { summary: "Tentative", status: "tentative", start: { dateTime: "2026-10-27T04:00:00Z" }, end: { dateTime: "2026-10-27T04:30:00Z" } },
    { summary: "Malformed", start: { dateTime: "not a date" }, end: { dateTime: "2026-10-27T05:00:00Z" } },
  ]);

  assert.deepEqual(events, [
    { start: "2026-10-27T02:00:00.000Z", end: "2026-10-27T02:30:00.000Z", category: "confirmed_consultation", all_day: false },
    { start: "2026-10-27T00:00:00.000Z", end: "2026-10-28T00:00:00.000Z", category: "owner_absence", all_day: true },
  ].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)));
  assert.equal(JSON.stringify(events).includes("customer@example.com"), false);
  assert.equal(JSON.stringify(events).includes("Private family appointment"), false);
  assert.equal(JSON.stringify(events).includes("EWM-123"), false);
});

