import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Preview disables Production Calendar OAuth link before it is assigned", async () => {
  const src = await readFile(new URL("../../crm.js", import.meta.url), "utf8");
  const a = src.indexOf("async function loadCalendarConnection()");
  const part = src.slice(a, a + 4000);
  const guard = part.indexOf('location.hostname.toLowerCase() !== "energywithmark.com.au"');
  const link = part.indexOf("calendarConnectNode.href = ");
  assert.ok(a >= 0 && guard >= 0 && link > guard);
  assert.match(part, /calendarConnectNode\.removeAttribute\("href"\)/);
  assert.match(part, /calendarConnectNode\.setAttribute\("aria-disabled", "true"\)/);
  assert.match(part, /calendarCheckNode\.disabled = true/);
});

test("Preview cannot query Production availability through the owner action", async () => {
  const src = await readFile(new URL("../../crm.js", import.meta.url), "utf8");
  const a = src.indexOf("async function checkCalendarAvailability()");
  const part = src.slice(a, src.indexOf("\n}\n", a));
  const guard = part.indexOf('location.hostname.toLowerCase() !== "energywithmark.com.au"');
  const query = part.indexOf('fetch(CALENDAR_API_BASE + "/availability?" + query');
  assert.ok(a >= 0 && guard >= 0 && query > guard);
  assert.match(part.slice(guard, query), /return;/);
  assert.match(part, /Calendar availability is disabled in Preview/);
  assert.match(part, /credentials: "same-origin"/);
});
