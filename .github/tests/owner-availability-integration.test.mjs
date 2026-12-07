import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { isAvailabilityBlockId, validateOwnerAvailabilityBlock } from "../../functions/api/crm/owner-availability-policy.mjs";
import { melbourneLocalInstant } from "../../crm/daily-plan-policy.mjs";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const sample = {
  id: "2c4c8f2b-58fb-4aa6-9e1e-8a310c77e919",
  starts_at: "2026-10-29T01:30:00.000Z",
  ends_at: "2026-10-29T02:30:00.000Z",
  label: "Leave",
};

test("unavailable time restricts labels and requires valid intervals", () => {
  assert.deepEqual(validateOwnerAvailabilityBlock(sample, Date.parse("2026-10-28T00:00:00Z")), sample);
  assert.equal(isAvailabilityBlockId(sample.id), true);
  assert.equal(isAvailabilityBlockId("not-a-uuid"), false);
  assert.match(validateOwnerAvailabilityBlock({ ...sample, label: "Medical details" }, Date.parse("2026-10-28T00:00:00Z")).error, /listed availability label/);
  assert.match(validateOwnerAvailabilityBlock({ ...sample, ends_at: sample.starts_at }, Date.parse("2026-10-28T00:00:00Z")).error, /valid future/);
});
test("Melbourne inputs are interpreted as Melbourne time in both seasons", () => {
  assert.equal(melbourneLocalInstant("2026-10-28", 9, 30), "2026-10-27T22:30:00.000Z");
  assert.equal(melbourneLocalInstant("2026-06-15", 9, 30), "2026-06-14T23:30:00.000Z");
  assert.equal(melbourneLocalInstant("2026-10-04", 2, 30), null);
});
test("database migration sequence preserves analytics and availability through 0037", async () => {
  const files = (await readdir(new URL("../../migrations/", import.meta.url))).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  const {ALL_NAMES}=await import('../../functions/production-migration-engine.mjs');
  assert.equal(files.length,37);
  assert.deepEqual(files,ALL_NAMES);
  assert.deepEqual(files.map(name => Number(name.slice(0,4))), Array.from({ length: 37 }, (_, i) => i + 1));
  assert.ok(files.includes("0022_anonymous_analytics_aggregate.sql"));
  assert.ok(files.includes("0026_owner_unavailability_blocks.sql"));
  assert.match(await read("../../migrations/0026_owner_unavailability_blocks.sql"), /CREATE TABLE IF NOT EXISTS owner_unavailability_blocks/);
});
test("owner route and Calendar busy merger enforce privacy controls", async () => {
  const owner = await read("../../functions/api/crm/owner-availability.ts");
  const calendar = await read("../../functions/api/crm/calendar/availability.ts");
  assert.match(owner, /requireOwner\(request, env\)/);
  assert.match(owner, /request\.headers\.get\("Origin"\) !== new URL\(request\.url\)\.origin/);
  assert.match(owner, /created_by=\?/);
  assert.match(owner, /status='cancelled',cancelled_at/);
  assert.match(calendar, /created_by=\?/);
  assert.match(calendar, /privateBusy/);
  assert.match(calendar, /providerBusy/);
  assert.doesNotMatch(calendar, /SELECT[\s\S]*?\blabel\b[\s\S]*?FROM owner_unavailability_blocks/i);
});
test("integrated owner CRM wires actual Today and availability endpoints", async () => {
  const html = await read("../../crm/index.html");
  const ownerUI = await read("../../crm/owner-availability.mjs");
  const todayUI = await read("../../crm/today-summary-view.mjs");
  assert.match(html, /id="owner-availability-form"/);
  assert.match(html, /id="today-summary-verified"/);
  assert.match(ownerUI, /\/api\/crm\/owner-availability/);
  assert.match(ownerUI, /method: "DELETE"/);
  assert.match(ownerUI, /melbourneLocalInstant/);
  assert.match(todayUI, /\/api\/crm\/today-summary/);
  assert.match(todayUI, /fetch\("\/api\/crm\/enquiries", \{/);
  assert.match(todayUI, /method: "PATCH", credentials: "same-origin"/);
  assert.doesNotMatch(todayUI, /method: "(?:POST|DELETE)"/);
  assert.doesNotMatch(todayUI, /fetch\("\/api\/crm\/calendar\/[^"]+"[\s\S]{0,120}method: "(?:POST|PATCH|DELETE)"/);
});
