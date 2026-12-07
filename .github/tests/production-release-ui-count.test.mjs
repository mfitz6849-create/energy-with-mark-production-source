import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { RELEASE_MIGRATIONS } from "../../functions/production-release-preflight.mjs";

test("owner release pages follow the current 37-migration gate", async () => {
  const [evidence, setup] = await Promise.all([
    readFile(new URL("../../crm/release/evidence-view.mjs", import.meta.url), "utf8"),
    readFile(new URL("../../crm/setup/production-release.js", import.meta.url), "utf8")
  ]);
  const expected = RELEASE_MIGRATIONS.length;
  assert.equal(expected, 37);
  assert.match(evidence, new RegExp("const expectedMigrationCount=" + expected + ";"));
  assert.match(setup, new RegExp("const expectedMigrationCount=" + expected + ";"));
  assert.match(evidence, /count===expectedMigrationCount/);
  assert.match(setup, /applied_count === expectedMigrationCount/);
  assert.match(setup, /notAtExpectedMigrationState/);
  assert.doesNotMatch(evidence, /26/);
  assert.doesNotMatch(setup, /26/);
});
