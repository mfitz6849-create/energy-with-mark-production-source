import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("all CRM updates require same-origin, including preference changes and ordinary follow-ups", async () => {
  const source = await readFile(new URL("../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const onRequestPatch:");
  const origin = source.indexOf('request.headers.get("Origin") !== new URL(request.url).origin', start);
  const access = source.indexOf("await isOwnerAccess(request, env)", start);
  const payload = source.indexOf("const raw = await request.text()", start);
  const completion = source.indexOf("if (body.complete_action !== undefined)", start);
  const preference = source.indexOf("if (body.do_not_contact !== undefined", start);
  assert.ok(start >= 0 && origin > start && origin < access && access < payload && payload < completion && completion < preference);
  assert.equal(source.slice(start).match(/request\.headers\.get\("Origin"\)/g)?.length, 1);
  assert.match(source, /if \(restrictionChanged && !ownerNote\)/);
  assert.match(source, /UPDATE people SET do_not_contact/);
  assert.match(source, /owner_contact_preference_updated/);
  assert.match(source, /owner_task_completed/);
});

test("original enquiry GET remains owner-authenticated but does not demand an Origin header", async () => {
  const source = await readFile(new URL("../../functions/api/crm/enquiries.ts", import.meta.url), "utf8");
  const get = source.slice(source.indexOf("export const onRequestGet:"),source.indexOf("export const onRequestPatch:"));
  assert.match(get, /isOwnerAccess\(request, env\)/);
  assert.doesNotMatch(get, /request\.headers\.get\("Origin"\)/);
});

test("browser update calls use same-origin fetch without disabling credentials", async () => {
  for (const relativePath of ["../../crm.js","../../crm/today-summary-view.mjs"]) {
    const source = await readFile(new URL(relativePath,import.meta.url),"utf8");
    assert.match(source, /\/api\/crm\/enquiries/);
    assert.doesNotMatch(source,/credentials:\s*["']omit["']/);
  }
});
