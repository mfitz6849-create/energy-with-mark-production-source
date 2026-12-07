import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIncentiveGuidance, INCENTIVE_REVIEWED_ON, INCENTIVE_SOURCES } from "../../functions/incentives.js";

const calculatorSource = readFileSync(new URL("../../calculator.js", import.meta.url), "utf8");

test("solar support links to the regulator without inventing eligibility, amount, or discount", () => {
  const guidance = buildIncentiveGuidance({ postcode: "2000", property_type: "home", battery_interest: "no" });
  assert.equal(guidance.reviewed_on, INCENTIVE_REVIEWED_ON);
  assert.equal(guidance.postcode, "2000");
  assert.equal(guidance.solar_stcs.status, "may_apply");
  assert.equal(guidance.solar_stcs.estimate, null);
  assert.equal(guidance.battery_program, null);
  assert.equal(guidance.state_and_local.jurisdiction, "NSW");
  assert.equal(guidance.state_and_local.status, "conditional_loan_up_to_15000_discount_not_confirmed_open");
  assert.equal(guidance.state_and_local.source_url, INCENTIVE_SOURCES.nswHomeEnergySaver);
  assert.ok(guidance.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.directory));
  assert.equal(guidance.pricing.incentive_value_deducted_aud, null);
  assert.equal(guidance.pricing.solar_certificate_discount_applied, false);
});

test("battery guidance gives the official conditional pathway without claiming a customer amount", () => {
  const guidance = buildIncentiveGuidance({
    postcode: "4000", property_type: "business", battery_interest: "compare", battery_install_date: "2027-03-15",
  });
  assert.equal(guidance.battery_program.status, "check_if_battery_is_relevant");
  assert.equal(guidance.battery_program.source_url, INCENTIVE_SOURCES.batteryProgram);
  assert.match(guidance.battery_program.message, /small businesses through small-scale technology certificates/);
  assert.match(guidance.battery_program.message, /first 50 kWh of usable capacity/);
  assert.match(guidance.battery_program.message, /not a flat percentage or customer-specific dollar estimate/);
  assert.doesNotMatch(guidance.battery_program.message, /around-30% discount/);
  assert.equal(guidance.battery_program.estimate, null);
  assert.equal(guidance.installation_date_for_battery_check, "2027-03-15");
  assert.equal(guidance.pricing.battery_program_discount_applied, false);
});

test("Tasmania guidance identifies the closed Energy Saver Loan Scheme and keeps federal/local eligibility conditional", () => {
  const guidance = buildIncentiveGuidance({ postcode: "7000", property_type: "home", battery_interest: "compare" });
  assert.equal(guidance.reviewed_on, "2026-11-04");
  assert.equal(guidance.state_and_local.jurisdiction, "TAS");
  assert.equal(guidance.state_and_local.status, "tas_energy_saver_loan_closed_check_federal_and_local");
  assert.match(guidance.state_and_local.message, /closed to new applications on 1 September 2025/i);
  assert.match(guidance.state_and_local.message, /cannot confirm eligibility or calculate a customer amount/i);
  assert.ok(guidance.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.tasEnergySaverLoanSchemeClosure));
  assert.equal(guidance.state_and_local.estimate, null);
  assert.equal(guidance.pricing.incentive_value_deducted_aud, null);
  assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
});

test("Western Australian home battery guidance separates the state rebate and loan without estimating either", () => {
  const guidance = buildIncentiveGuidance({ postcode: "6000", property_type: "home", battery_interest: "yes", battery_install_date: "2026-10-26" });
  assert.equal(guidance.reviewed_on, INCENTIVE_REVIEWED_ON);
  assert.equal(guidance.state_and_local.status, "conditional_wa_battery_rebate_and_loan");
  assert.equal(guidance.state_and_local.source_url, INCENTIVE_SOURCES.waResidentialBatteryScheme);
  assert.match(guidance.state_and_local.message, /up to \$1,300 for Synergy customers or \$3,800 for Horizon Power customers/);
  assert.match(guidance.state_and_local.message, /capped at 10 kWh usable capacity/);
  assert.match(guidance.state_and_local.message, /join an eligible Virtual Power Plant/);
  assert.match(guidance.state_and_local.message, /Loans are debt, not grants/);
  assert.equal(guidance.state_and_local.estimate, null);
  assert.equal(guidance.pricing.incentive_value_deducted_aud, null);
  assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
});

test("closed Queensland and NT battery programs are identified without implying a state rebate is available", () => {
  const qld = buildIncentiveGuidance({ postcode: "4000", property_type: "home", battery_interest: "yes" });
  assert.equal(qld.state_and_local.status, "conditional_qld_solar_for_renters_and_battery_review");
  assert.equal(qld.state_and_local.source_url, INCENTIVE_SOURCES.qldSolarRenters);
  assert.match(qld.state_and_local.message, /Battery Booster rebate is closed to new applications/);
  assert.match(qld.state_and_local.message, /separate federal battery certificate pathway may apply/);
  assert.ok(qld.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.qldBatteryBooster));
  assert.equal(qld.state_and_local.estimate, null);
  assert.equal(qld.pricing.state_or_local_incentive_applied, false);

  const nt = buildIncentiveGuidance({ postcode: "0800", property_type: "apartment", battery_interest: "compare" });
  assert.equal(nt.state_and_local.status, "nt_battery_scheme_closed_check_federal");
  assert.equal(nt.state_and_local.source_url, INCENTIVE_SOURCES.ntHomeBusinessBatteryScheme);
  assert.match(nt.state_and_local.message, /closed to new grants/);
  assert.match(nt.state_and_local.message, /may be separate/);
  assert.equal(nt.state_and_local.estimate, null);
  assert.equal(nt.pricing.incentive_value_deducted_aud, null);
});

test("business and farm guidance covers the conditional mid-scale SRES pathway without estimating rewards", () => {
  for (const property_type of ["business", "farm"]) {
    const guidance = buildIncentiveGuidance({ property_type, battery_interest: "no" });
    assert.equal(guidance.mid_scale_solar.status, "check_project_capacity_and_transition_rules");
    assert.equal(guidance.mid_scale_solar.source_url, INCENTIVE_SOURCES.midScaleSolar);
    assert.match(guidance.mid_scale_solar.message, /more than 100 kW and up to 1 MW/);
    assert.match(guidance.mid_scale_solar.message, /related solar installations or power stations/);
    assert.match(guidance.mid_scale_solar.message, /1 October 2026/);
    assert.match(guidance.mid_scale_solar.message, /mid to late November 2026/);
    assert.match(guidance.mid_scale_solar.message, /STCs or Renewable Electricity Guarantee of Origin \(REGO\) certificates/);
    assert.equal(guidance.mid_scale_solar.estimate, null);
    assert.equal(guidance.pricing.incentive_value_deducted_aud, null);
  }
});

test("mid-scale guidance is omitted for non-commercial property categories", () => {
  const guidance = buildIncentiveGuidance({ property_type: "home", battery_interest: "no" });
  assert.equal(guidance.mid_scale_solar, null);
});

test("detailed result places four headline answers and remaining annual bill before scenario details", () => {
  for (const label of [
    "Estimated annual bill savings", "Likely solar size", "Indicative installed purchase price", "Possible government incentives",
  ]) assert.ok(calculatorSource.includes(`answerCard("${label}"`), `missing headline answer: ${label}`);
  assert.ok(calculatorSource.includes("aria-label") && calculatorSource.includes("Four key estimate answers"));
  assert.ok(calculatorSource.includes("pdfSavingsNote"), "PDF summary should include the entered bill-period equivalent when available");
  const answersPosition = calculatorSource.indexOf("report.append(answers)");
  const remainingPosition = calculatorSource.indexOf("Estimated remaining annual bill after Solar option A");
  const comparisonPosition = calculatorSource.indexOf('report.append(node("h3", "Three paths to compare"))');
  assert.ok(answersPosition >= 0 && remainingPosition > answersPosition && comparisonPosition > remainingPosition);
});

test("postcodes identify NSW, ACT, Victoria and Northern Territory without deciding eligibility", () => {
  const nsw = buildIncentiveGuidance({ postcode: "2000", property_type: "home", battery_interest: "no" });
  assert.equal(nsw.jurisdiction, "NSW");
  assert.equal(buildIncentiveGuidance({ postcode: "2619", property_type: "home", battery_interest: "no" }).jurisdiction, "NSW");
  assert.match(nsw.state_and_local.message, /zero-interest loans up to \$15,000/);
  assert.match(nsw.state_and_local.message, /discount applications were coming soon/);
  assert.match(nsw.state_and_local.message, /A loan is debt, not a grant/);
  assert.equal(nsw.pricing.incentive_value_deducted_aud, null);

  const act = buildIncentiveGuidance({ postcode: "2600", property_type: "apartment", battery_interest: "no" });
  assert.equal(act.jurisdiction, "ACT");
  assert.match(act.state_and_local.message, /up to \$2,500/);
  assert.match(act.state_and_local.message, /from \$2,000 to \$20,000/);
  assert.match(act.state_and_local.message, /3% rate/);
  assert.match(act.state_and_local.message, /zero-interest loan up to \$10,000/);
  assert.equal(act.state_and_local.official_sources.length, 3);

  const vic = buildIncentiveGuidance({ postcode: "3000", property_type: "home", battery_interest: "no" });
  assert.equal(vic.jurisdiction, "VIC");
  assert.match(vic.state_and_local.message, /up to \$1,400/);
  assert.match(vic.state_and_local.message, /income cap of \$150,000/);

  const nt = buildIncentiveGuidance({ postcode: "0800", property_type: "home", battery_interest: "no" });
  assert.equal(nt.jurisdiction, "NT");
  assert.equal(nt.state_and_local.status, "jurisdiction_and_local_check_required");
});

test("Queensland landlord solar rebate is surfaced with its current tiers and no assumed eligibility", () => {
  const guidance = buildIncentiveGuidance({ postcode: "4000", property_type: "home", battery_interest: "no" });
  assert.equal(guidance.state_and_local.status, "conditional_qld_solar_for_renters_and_battery_review");
  assert.equal(guidance.reviewed_on, "2026-11-04");
  assert.match(guidance.state_and_local.message, /program details reviewed 28 October 2026/);
  assert.match(guidance.state_and_local.message, /\$2,500 for at least 3 kW but under 4 kW/);
  assert.match(guidance.state_and_local.message, /\$3,000 for at least 4 kW but under 5 kW/);
  assert.match(guidance.state_and_local.message, /\$3,500 for 5 kW or more/);
  assert.match(guidance.state_and_local.message, /lower of inverter capacity or total panel capacity/);
  assert.match(guidance.state_and_local.message, /\$1,000 or less per week/);
  assert.match(guidance.state_and_local.message, /at least eight months remaining/);
  assert.match(guidance.state_and_local.message, /Apartments are generally not eligible/);
  assert.match(guidance.state_and_local.message, /confirms no eligibility or rebate amount and deducts no value/);
  assert.equal(guidance.state_and_local.estimate, null);
  assert.equal(guidance.pricing.state_or_local_incentive_applied, false);

  const apartment = buildIncentiveGuidance({ postcode: "4000", property_type: "apartment", battery_interest: "no" });
  assert.match(apartment.state_and_local.message, /Apartments are generally not eligible/);
});

test("postcode alone does not claim an exact council or a state grant where none is verified", () => {
  const qld = buildIncentiveGuidance({ postcode: "4000", property_type: "home", battery_interest: "no" });
  assert.equal(qld.jurisdiction, "QLD");
  assert.equal(qld.state_and_local.local_status, "council_and_address_check_required");
  assert.equal(qld.state_and_local.status, "conditional_qld_solar_for_renters_and_battery_review");
  assert.equal(qld.state_and_local.source_url, INCENTIVE_SOURCES.qldSolarRenters);
  assert.match(qld.state_and_local.message, /eligible individual landlords/);
  assert.match(qld.state_and_local.message, /conditional approval before installation/);
  assert.match(qld.state_and_local.message, /exact property requirements/);
  assert.ok(qld.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.directory));
  assert.equal(qld.pricing.state_or_local_incentive_applied, false);
});

test("customer and PDF outputs render all official sources returned by the jurisdiction registry", () => {
  assert.ok(calculatorSource.includes("Array.isArray(item.official_sources)"));
  assert.ok(calculatorSource.includes("source.label || \"Official details\""));
  assert.ok(calculatorSource.includes("sourceList"));
});

test("invalid postcode or calendar date never becomes a location or eligibility claim", () => {
  const guidance = buildIncentiveGuidance({
    postcode: "999", property_type: "community", battery_interest: "yes", battery_install_date: "2030-99-99",
  });
  assert.equal(guidance.postcode, null);
  assert.equal(guidance.installation_date_for_battery_check, null);
  assert.equal(guidance.state_and_local.status, "postcode_required");
  assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
});



test("South Australian residential battery guidance identifies the closed state scheme without assuming a federal amount", () => {
  const guidance = buildIncentiveGuidance({ postcode: "5000", property_type: "home", battery_interest: "yes" });
  assert.equal(guidance.state_and_local.status, "sa_home_battery_scheme_closed_check_federal");
  assert.equal(guidance.state_and_local.source_url, INCENTIVE_SOURCES.saHomeBatteryScheme);
  assert.match(guidance.state_and_local.message, /closed and is not accepting new applications/);
  assert.match(guidance.state_and_local.message, /separate Australian Government battery incentive may apply/);
  assert.equal(guidance.state_and_local.estimate, null);
  assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
});

test("South Australian business guidance marks the former Powering Business Grant closed and excludes standalone solar", () => {
  const guidance = buildIncentiveGuidance({ postcode: "5000", property_type: "business", battery_interest: "no" });
  assert.equal(guidance.state_and_local.status, "sa_powering_business_grant_closed_check_federal");
  assert.equal(guidance.state_and_local.source_url, INCENTIVE_SOURCES.saPoweringBusinessGrant);
  assert.equal(guidance.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.saFederalEnergyAdvice), false);
  assert.match(guidance.state_and_local.message, /applications for the Powering Business Grant are closed/);
  assert.match(guidance.state_and_local.message, /did not fund stand-alone solar PV/);
  assert.equal(guidance.state_and_local.estimate, null);
  assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
});


test("NSW business battery incentive is conditional, quote-based and never deducted from price", () => {
  for (const property_type of ["business", "farm"]) {
    const guidance = buildIncentiveGuidance({ postcode: "2000", property_type, battery_interest: "yes" });
    assert.equal(guidance.state_and_local.status, "conditional_nsw_business_battery_discount_quote_required");
    assert.equal(guidance.state_and_local.source_url, INCENTIVE_SOURCES.nswBusinessBatteryScheme);
    assert.match(guidance.state_and_local.message, /from 1 September 2026/);
    assert.match(guidance.state_and_local.message, /between 20 kWh and 30 MWh/);
    assert.match(guidance.state_and_local.message, /about 20–30%/);
    assert.match(guidance.state_and_local.message, /about 30–40%/);
    assert.match(guidance.state_and_local.message, /cannot confirm eligibility, calculate a discount or deduct any value/);
    assert.ok(guidance.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.nswBusinessBatteryScheme));
    assert.equal(guidance.state_and_local.estimate, null);
    assert.equal(guidance.pricing.incentive_value_deducted_aud, null);
    assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
  }

  const noBattery = buildIncentiveGuidance({ postcode: "2000", property_type: "business", battery_interest: "no" });
  assert.notEqual(noBattery.state_and_local.status, "conditional_nsw_business_battery_discount_quote_required");
});

test("NSW VPP incentive is surfaced only for eligible property pathways without inventing value", () => {
  const home = buildIncentiveGuidance({ postcode: "2000", property_type: "home", battery_interest: "compare" });
  assert.ok(home.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.nswVppIncentive));
  assert.match(home.state_and_local.message, /households and small businesses with a grid-connected battery over 2 kWh and up to 50 kWh/);
  assert.match(home.state_and_local.message, /capacity made available to the grid up to 28 kWh/);
  assert.match(home.state_and_local.message, /provider and its contract/);
  assert.match(home.state_and_local.message, /Apartment-building batteries and off-grid systems are excluded/);
  assert.match(home.state_and_local.message, /estimates no VPP payment and deducts no value/);
  assert.equal(home.state_and_local.estimate, null);
  assert.equal(home.pricing.incentive_value_deducted_aud, null);

  const business = buildIncentiveGuidance({ postcode: "2000", property_type: "business", battery_interest: "yes" });
  assert.ok(business.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.nswVppIncentive));
  assert.ok(business.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.nswBusinessBatteryScheme));
  assert.match(business.state_and_local.message, /eligible households and small businesses/);
  assert.equal(business.pricing.state_or_local_incentive_applied, false);

  const noBattery = buildIncentiveGuidance({ postcode: "2000", property_type: "home", battery_interest: "no" });
  assert.equal(noBattery.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.nswVppIncentive), false);
  const apartment = buildIncentiveGuidance({ postcode: "2000", property_type: "apartment", battery_interest: "yes" });
  assert.equal(apartment.state_and_local.official_sources.some((source) => source.url === INCENTIVE_SOURCES.nswVppIncentive), false);
});

test("cross-border postal areas do not select a state-specific incentive from postcode alone", () => {
  for (const postcode of ["0872", "2406", "2540", "2611", "2618", "2620", "3644", "3691", "3707", "4375", "4377", "4380", "4383", "4385", "4825"]) {
    const guidance = buildIncentiveGuidance({ postcode, property_type: "home", battery_interest: "yes" });
    assert.equal(guidance.state_and_local.jurisdiction, null);
    assert.equal(guidance.state_and_local.status, "jurisdiction_unconfirmed");
    assert.equal(guidance.state_and_local.source_url, INCENTIVE_SOURCES.directory);
    assert.match(guidance.state_and_local.message, /unconfirmed jurisdiction/);
    assert.equal(guidance.state_and_local.estimate, null);
    assert.equal(guidance.pricing.state_or_local_incentive_applied, false);
  }
});
