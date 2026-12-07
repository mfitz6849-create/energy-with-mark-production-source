import test from "node:test";
import assert from "node:assert/strict";
import { prepareAssessmentExplanation } from "../../../crm/assessment-explanation.mjs";

const financial = {
  status: "owner_approved_verified",
  scenarios: [
    { label: "Solar only", size_kw: 6.6, annual_savings_range_aud: [900, 1300], installed_cost_range_aud: [7000, 11000], simple_payback_years_range: [5, 12] },
    { label: "Solar and battery", size_kw: 6.6, battery_usable_kwh: 10, annual_savings_range_aud: [1100, 1500], installed_cost_range_aud: [14000, 19000] },
  ],
};

test("prepares comparisons from approved figures and labels them as estimates", () => {
  const result = prepareAssessmentExplanation(financial, "options");
  assert.equal(result.ok, true);
  assert.match(result.text, /Solar only: 6\.6 kW solar/);
  assert.match(result.text, /A\$7,000–A\$11,000 indicative installed cost/);
  assert.match(result.text, /not a final installer design, price, grant decision or guarantee/);
});

test("battery guidance does not claim value or calculate an incremental premium", () => {
  const result = prepareAssessmentExplanation(financial, "battery");
  assert.equal(result.ok, true);
  assert.match(result.text, /does not decide whether the extra battery cost is worthwhile/);
  assert.doesNotMatch(result.text, /A\$7,000–A\$11,000/);
});

test("withholds unapproved figures and escalates current or installer-only claims", () => {
  assert.equal(prepareAssessmentExplanation({ status: "not_owner_approved", scenarios: financial.scenarios }, "options").ok, false);
  assert.match(prepareAssessmentExplanation(financial, "incentives").text, /current check against the relevant official scheme/);
  assert.match(prepareAssessmentExplanation(financial, "backup").text, /qualified installer must confirm/);
  assert.equal(prepareAssessmentExplanation(financial, "unknown").ok, false);
});
