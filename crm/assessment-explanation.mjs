const topics = new Set(["options", "battery", "savings", "payback", "uncertainty", "incentives", "backup", "site"]);

function audRange(value) {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite) || value[0] > value[1]) return null;
  const dollars = amount => `A${new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 }).format(amount)}`;
  return `${dollars(value[0])}–${dollars(value[1])}`;
}

function describeScenario(scenario) {
  const details = [];
  if (Number.isFinite(scenario.size_kw)) details.push(`${scenario.size_kw} kW solar`);
  if (Number.isFinite(scenario.battery_usable_kwh)) details.push(`${scenario.battery_usable_kwh} kWh usable battery`);
  const savings = audRange(scenario.annual_savings_range_aud);
  const cost = audRange(scenario.installed_cost_range_aud);
  const payback = Array.isArray(scenario.simple_payback_years_range) && scenario.simple_payback_years_range.length === 2
    ? `${scenario.simple_payback_years_range[0]}–${scenario.simple_payback_years_range[1]} years simple payback` : null;
  const benefit = audRange(scenario.ten_year_net_benefit_range_aud);
  if (savings) details.push(`${savings} estimated annual savings`);
  if (cost) details.push(`${cost} indicative installed cost`);
  if (payback) details.push(payback);
  if (benefit) details.push(`${benefit} modeled ten-year net result`);
  return `${scenario.label}: ${details.length ? details.join(", ") : "the report includes no comparable numeric figures for this option"}.`;
}

/** Builds conservative owner-editable explanation text from verified report figures only. */
export function prepareAssessmentExplanation(financial, topic) {
  if (!topics.has(topic)) return { ok: false, text: "Choose a supported discussion topic." };
  if (financial?.status !== "owner_approved_verified" || !Array.isArray(financial.scenarios) || financial.scenarios.length === 0) {
    return { ok: false, text: "No owner-approved, integrity-checked assessment figures are available. Do not quote estimates; review the report before replying." };
  }
  const scenarios = financial.scenarios.filter(item => item && typeof item.label === "string").slice(0, 8);
  if (!scenarios.length) return { ok: false, text: "The approved report has no usable comparison figures. Review it before replying." };
  const selected = topic === "battery" ? scenarios.filter(item => Number.isFinite(item.battery_usable_kwh)) : scenarios;
  const lines = selected.map(describeScenario);
  const caveat = "These are estimates from the approved assessment, based on its stated inputs and assumptions; they are not a final installer design, price, grant decision or guarantee. Please tell me which outcome matters most to you, and I can clarify the relevant assumptions.";
  let opening;
  switch (topic) {
    case "options": opening = "The assessment compares the following options so you can weigh the scope and modeled outcomes:"; break;
    case "battery": opening = selected.length
      ? "The report includes these battery options. It does not decide whether the extra battery cost is worthwhile for your priorities, so we can compare the assumptions and your evening use together:"
      : "The approved report does not contain a verified battery option to quote. I can review this with you before suggesting a comparison."; break;
    case "savings": opening = "The annual savings ranges below are the estimates in your approved assessment; actual results depend on usage, tariff and system performance:"; break;
    case "payback": opening = "The report's modeled payback and ten-year outcomes are shown below. They depend on the stated assumptions and are not guaranteed returns:"; break;
    case "uncertainty": opening = "The report uses estimates and assumptions rather than a final site-verified design. These are the options and figures it records:"; break;
    case "incentives": return { ok: true, text: "I can explain the assessment, but incentive eligibility, amounts and deadlines need a current check against the relevant official scheme before I describe them. No grant or rebate approval is implied by the assessment." };
    case "backup": return { ok: true, text: "Backup capability depends on the specific equipment, circuits and installation design. The assessment is not a backup approval; a qualified installer must confirm what can be backed up and any limits before a proposal is prepared." };
    case "site": return { ok: true, text: "The assessment cannot confirm roof suitability, shading, switchboard condition, phase, export approval or equipment compatibility. A qualified installer must verify any relevant site and electrical details before final design or pricing." };
  }
  if (topic === "battery" && !selected.length) return { ok: true, text: `${opening}\n\n${caveat}` };
  return { ok: true, text: `${opening}\n\n${lines.join("\n")}\n\n${caveat}` };
}
