import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Cloudflare Worker checks directly execute all Preview safety regression suites", async () => {
  const runner = await readFile(new URL("../../workers/energy-with-mark-follow-up/scripts/run-test-groups.mjs",import.meta.url),"utf8");
  const required = [
    "preview-api-policy.test.mjs",
    "preview-pages-binding-gate.test.mjs",
    "preview-readiness-contract.test.mjs",
    "preview-status-screen.test.mjs",
    "preview-calendar-isolation.test.mjs",
  ];
  for (const filename of required) {
    assert.match(runner,new RegExp(filename.replaceAll(".", "\\.")));
  }
  assert.match(runner,/Consolidated Preview isolation and fictitious intake safety/);
  assert.match(runner,/spawnSync\(process\.execPath, args/);
  assert.match(runner,/if \(failures\) process\.exitCode = 1/);
});
