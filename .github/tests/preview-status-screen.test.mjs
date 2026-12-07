import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("readiness is an embedded, noindex, read-only diagnostic page, not a separate system", async () => {
  const root = new URL("../../preview-status/",import.meta.url);
  const page = await readFile(new URL("index.html",root),"utf8");
  const code = await readFile(new URL("ui.mjs",root),"utf8");
  assert.match(page,/<meta name="robots" content="noindex,nofollow">/);
  assert.match(page,/src="\/preview-status\/ui\.mjs"/);
  assert.match(code,/fetch\("\/api\/preview-readiness"/);
  assert.match(code,/method: "GET"/);
  assert.match(code,/credentials: "same-origin"/);
  assert.match(code,/hostname\.endsWith\("\." \+ rootHost\)/);
  assert.doesNotMatch(code,/method: "(?:POST|PATCH|PUT|DELETE)"/);
  assert.doesNotMatch(code,/\b(?:INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM)\b/i);
  assert.doesNotMatch(code,/innerHTML|eval\(/);
});

test("screen only indicates readiness when the HTTP result and all 26 migrations agree", async () => {
  const code = await readFile(new URL("../../preview-status/ui.mjs",import.meta.url),"utf8");
  assert.match(code,/data\.ready === true && data\.expected_migrations === 26 && data\.applied_migrations === 26/);
  assert.match(code,/state === "ready_for_isolated_testing"/);
  assert.match(code,/!response\.ok && data\.ready === false/);
  assert.match(code,/No test is authorised/);
});
