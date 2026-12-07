import test from "node:test";
import assert from "node:assert/strict";
import { buildIncentiveGuidance } from "../functions/incentives.js";

const guide = (postcode, property_type, battery_interest = "no") =>
  buildIncentiveGuidance({ postcode, property_type, battery_interest });

test("mid-scale guidance respects the >100 kW to 1 MW related-capacity boundary", () => {
  const item = guide("3000", "business").mid_scale_solar;
  assert.ok(item);
  assert.match(item.message, /more than 100 kW and up to 1 MW/);
  assert.match(item.message, /related solar installations or power stations/);
  assert.match(item.message, /1 October 2026/);
  assert.equal(item.estimate, null);
});

test("all eight Australian jurisdictions resolve from unambiguous representative postcodes", () => {
  const postcodes = {
    NSW: "2000", VIC: "3000", QLD: "4000", SA: "5000",
    WA: "6000", TAS: "7000", ACT: "2600", NT: "0800",
  };
  for (const [jurisdiction, postcode] of Object.entries(postcodes)) {
    assert.equal(guide(postcode, "home").jurisdiction, jurisdiction, postcode);
  }
});

test("cross-border postcodes do not produce a false state eligibility assessment", () => {
  for (const postcode of ["2611", "2620", "3644", "4825"]) {
    const item = guide(postcode, "home");
    assert.equal(item.jurisdiction, null, postcode);
    assert.equal(item.state_and_local.status, "jurisdiction_unconfirmed", postcode);
  }
});

test("state and federal incentive guidance never awards or deducts a customer rebate", () => {
  for (const postcode of ["2000", "3000", "4000", "5000", "6000", "7000", "2600", "0800"]) {
    for (const property_type of ["home", "business"]) {
      const item = guide(postcode, property_type, "compare");
      assert.equal(item.solar_stcs.estimate, null);
      assert.equal(item.battery_program.estimate, null);
      assert.equal(item.state_and_local.estimate, null);
      assert.equal(item.pricing.incentive_value_deducted_aud, null);
      assert.equal(item.pricing.state_or_local_incentive_applied, false);
    }
  }
});

test("the NSW discount is not declared open or guaranteed", () => {
  const item = guide("2000", "home").state_and_local;
  assert.match(item.message, /discount applications.*coming soon/i);
  assert.equal(item.estimate, null);
});
