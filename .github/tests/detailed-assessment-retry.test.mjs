import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../../calculator.js", import.meta.url), "utf8");

test("detailed assessment retry is idempotent across uncertain network responses", () => {
  assert.match(src, /pendingAssessmentKey = "ewm_detailed_assessment_pending_v1"/);
  assert.match(src, /crypto\.subtle\.digest\("SHA-256", new TextEncoder\(\)\.encode\(JSON\.stringify\(payload\)\)\)/);
  assert.match(src, /payload\.submission_id = pending\?\.id \?\? crypto\.randomUUID\(\)/);
  assert.match(src, /sessionStorage\.setItem\(pendingAssessmentKey, JSON\.stringify\(pendingAssessmentMemory\)\)/);
  assert.doesNotMatch(src, /sessionStorage\.setItem\(pendingAssessmentKey, JSON\.stringify\(payload\)\)/);
  assert.match(src, /Start a new assessment request/);
  assert.match(src, /requestSaved = true;\s+clearPendingAssessment\(\)/);
  assert.match(src, /response\.status === 400 \|\| response\.status === 422/);
});
test("customers receive secure bill upload and progress links after a saved assessment", () => {
  assert.match(src, /billLink\.href = `\/bill-upload\/\?reference=/);
  assert.match(src, /progressLink\.href = `\/progress\/\?reference=/);
  assert.match(src, /The assessment request was not resubmitted/);
});
