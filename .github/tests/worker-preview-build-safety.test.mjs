import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { verifyLocalPreviewBindings, verifyPreviewBindings } from "../../workers/energy-with-mark-follow-up/scripts/verify-preview-binding.mjs";

test("separate build and verification; Preview command never migrates D1", async () => {
  const pkg = JSON.parse(await readFile(
    new URL("../../workers/energy-with-mark-follow-up/package.json", import.meta.url), "utf8"));
  // Keep the previously approved lightweight compilation command separate from release verification.
  assert.equal(pkg.scripts.build,"node --check src/index.js && wrangler deploy --dry-run --outdir /tmp/ewm-worker-build-check");
  assert.match(pkg.scripts.build, /&& wrangler deploy --dry-run --outdir \/tmp\/ewm-worker-build-check$/);
  assert.doesNotMatch(pkg.scripts.build,/d1 migrations apply|wrangler preview|--remote/);
  assert.match(pkg.scripts["test:release-contracts"],/--test.*\.github\/tests/);
  assert.match(pkg.scripts["test:release-worker-special"],/--experimental-loader.*detailed-estimate-loader\.mjs/);
  assert.match(pkg.scripts.verify,/wrangler pages functions build/);
  assert.match(pkg.scripts.verify,/wrangler deploy --dry-run$/);
  const workflow=await readFile(new URL("../workflows/public-source-verification.yml",import.meta.url),"utf8");
  assert.match(workflow,/run: node \.github\/scripts\/run-public-source-contracts\.mjs/);
  assert.match(workflow,/run: node scripts\/run-test-groups\.mjs/);
  assert.match(workflow,/if: always\(\)/);
  assert.doesNotMatch(workflow,/continue-on-error:|secrets\.|migrations apply/);
  assert.match(pkg.scripts.verify,/npm test/);
  assert.match(pkg.scripts.preview,/verify-preview-binding\.mjs && wrangler preview/);
  assert.doesNotMatch(pkg.scripts.preview,/d1 migrations apply|--remote/);
  assert.equal(pkg.devDependencies.wrangler,"4.152.0");
});

test("Worker Preview config matches isolated DB and Preview migration target", () => {
  assert.equal(verifyLocalPreviewBindings().valid,true);
});

test("Preview binding validation refuses Production or mismatched target", async () => {
  const worker = JSON.parse(await readFile(
    new URL("../../workers/energy-with-mark-follow-up/wrangler.jsonc", import.meta.url), "utf8"));
  const migration = JSON.parse(await readFile(
    new URL("../../workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc", import.meta.url), "utf8"));
  const altered = structuredClone(worker);
  altered.previews.d1_databases[0].database_id=altered.d1_databases[0].database_id;
  assert.throws(()=>verifyPreviewBindings(altered,migration));
  const dangerous=structuredClone(migration);
  dangerous.d1_databases[0].database_name="ewm-business-crm";
  assert.throws(()=>verifyPreviewBindings(worker,dangerous));
});
