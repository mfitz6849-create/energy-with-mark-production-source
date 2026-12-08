import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Production setup only submits the guarded, single 0029 inbox index migration", async () => {
  const [page, control, preflight, releaseView] = await Promise.all([
    readFile(new URL("../../crm/setup/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../crm/setup/production-upgrade.js", import.meta.url), "utf8"),
    readFile(new URL("../../functions/api/crm/production-release-preflight.ts", import.meta.url), "utf8"),
    readFile(new URL("../../crm/setup/production-release.js", import.meta.url), "utf8")
  ]);
  assert.match(page, /only pending approved migration is/);
  assert.match(page, /0029_acquisition_inbox_reply_indexes\.sql/);
  assert.match(page, /production-upgrade\.js\?v=0029-20261106-1/);
  assert.match(page, /production-release\.js\?v=20261208-evidence-refresh1/);
  assert.match(page, /Apply 0029 inbox indexes/);
  assert.doesNotMatch(page, /10 reviewed database updates|Apply database updates 0017/);
  assert.match(control, /const EXPECTED_APPLIED=28;/);
  assert.match(control, /const EXPECTED_COUNT=29;/);
  assert.match(control, /const NEXT_MIGRATION="0029_acquisition_inbox_reply_indexes\.sql";/);
  assert.match(control, /value\.applied===EXPECTED_APPLIED&&value\.next===NEXT_MIGRATION/);
  assert.match(control, /expectedApplied:EXPECTED_APPLIED,migration:NEXT_MIGRATION/);
  assert.equal((control.match(/method:"POST"/g) || []).length, 1);
  assert.doesNotMatch(control, /for\s*\(/);
  assert.match(preflight, /isIndexOnlyMigration\(nextState\)/);
  assert.match(preflight, /isInboxReplyIndexMigration\(nextState\)/);
  assert.match(preflight, /inspectInboxReplyIndexSchema\(metadata\.results\)/);
  assert.match(preflight, /inspectIndexOnlySchema\(metadata\.results\)/);
  assert.match(releaseView, /index_only_migration_ready/);
});
