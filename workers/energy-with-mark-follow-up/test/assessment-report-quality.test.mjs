import test from "node:test";
import assert from "node:assert/strict";
import { validateReturnedAssessmentManifest } from "../../../functions/assessment-report-quality.mjs";
import { readFile } from "node:fs/promises";

function completeManifest() {
  return {
    decision_answers: Object.fromEntries([
      "current_electricity_position", "annual_savings", "suitable_system_size", "indicative_installed_cost",
      "possible_government_support", "no_change_comparison", "ten_year_outcome", "payback", "recommendation", "uncertainty",
    ].map(key => [key, "Not estimated from available evidence; a bill-backed review is needed."])),
    report_sections: ["current_position", "decision_answers", "scenario_comparison", "incentives", "uncertainty", "proposal_evidence"],
    scenario_comparison: [
      { kind: "no_change", label: "Keep current supply", outcome_summary: "Continue current electricity supply; no equipment cost or solar saving is assumed." },
      { kind: "limited", label: "Solar comparison needs more information", outcome_summary: "A solar size and price are not estimated until the site and bill evidence are reviewed." },
    ],
    proposal_readiness: {
      received_evidence: [],
      requested_evidence: [{ key: "bill_pages", title: "Remaining bill pages", why_needed: "They may show other tariff periods and export credits.", safe_method: "bill_or_document" }],
      installer_only_checks: ["A qualified installer must verify electrical and site compliance."],
      customer_note: "You can discuss the options without supplying every item; ask Mark for help if needed.",
    },
  };
}

test("accepts a complete decision-focused report manifest with safe, prioritised proposal evidence", () => {
  assert.deepEqual(validateReturnedAssessmentManifest(completeManifest()), { ok: true });
});

test("rejects a report that omits one or more decision answers or the no-change comparison", () => {
  const missingAnswer = completeManifest();
  delete missingAnswer.decision_answers.payback;
  assert.equal(validateReturnedAssessmentManifest(missingAnswer).reason, "decision_answers_incomplete");
  const missingBaseline = completeManifest();
  missingBaseline.scenario_comparison = missingBaseline.scenario_comparison.slice(1);
  assert.equal(validateReturnedAssessmentManifest(missingBaseline).reason, "scenario_comparison_incomplete");
});

test("rejects excessive evidence requests or evidence without a safe method and reason", () => {
  const tooMany = completeManifest();
  tooMany.proposal_readiness.requested_evidence = Array(5).fill(tooMany.proposal_readiness.requested_evidence[0]);
  assert.equal(validateReturnedAssessmentManifest(tooMany).reason, "proposal_readiness_incomplete");
  const unsafe = completeManifest();
  unsafe.proposal_readiness.requested_evidence[0].safe_method = "climb onto roof";
  assert.equal(validateReturnedAssessmentManifest(unsafe).reason, "proposal_evidence_request_invalid");
});

test("the protected report-return route enforces the decision and safety completeness gate", async () => {
  const route = await readFile(new URL("../../../functions/api/crm/assessment-report.ts", import.meta.url), "utf8");
  const handoff = await readFile(new URL("../../../functions/assessment-ai-handoff.js", import.meta.url), "utf8");
  assert.match(route, /validateReturnedAssessmentManifest\(manifest\)/);
  assert.match(route, /assessment needs all decision answers/);
  assert.match(handoff, /scenario_comparison/);
  assert.match(handoff, /photo_from_ground/);
  assert.match(handoff, /never ask the customer to climb/);
});
