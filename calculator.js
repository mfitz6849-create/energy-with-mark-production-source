const year = document.querySelector("#year");
if (year) year.textContent = String(new Date().getFullYear());

const form = document.querySelector("#detailed-calculator");
const results = document.querySelector("#calculator-results");
const report = document.querySelector("#calculator-report");
const errorBox = document.querySelector("#calculator-error");
const next = document.querySelector("#solar-next-step");
const assessmentForm = document.querySelector("#calculator-assessment-form");
const intervalDataPanel = document.querySelector("#interval-data-panel");
const intervalDataFile = document.querySelector("#interval-data-file");
const monthlyUsagePanel = document.querySelector("#monthly-usage-panel");
const monthlyUsageFields = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].map((month) => form?.elements.namedItem(`monthly_usage_${month}`));
const monthlyImportRateFields = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].map((month) => form?.elements.namedItem(`monthly_import_rate_${month}`));
const updateMonthlyUsageVisibility = () => {
  const propertyType = form?.elements.namedItem("property_type")?.value;
  const existingSolar = form?.elements.namedItem("existing_solar")?.value;
  const commercialSite = ["business", "farm", "community"].includes(propertyType);
  const eligible = (propertyType === "home" || commercialSite) && ["no", "yes"].includes(existingSolar);
  const seasonalRatesEligible = eligible && (commercialSite || (propertyType === "home" && existingSolar === "no"));
  if (monthlyUsagePanel) monthlyUsagePanel.hidden = !eligible;
  if (!eligible) monthlyUsageFields.forEach((field) => { if (field) field.value = ""; });
  if (!seasonalRatesEligible) monthlyImportRateFields.forEach((field) => { if (field) field.value = ""; });
  monthlyImportRateFields.forEach((field) => { if (field) field.disabled = !seasonalRatesEligible; });
};
["property_type", "existing_solar"].forEach((name) => form?.elements.namedItem(name)?.addEventListener("change", updateMonthlyUsageVisibility));
updateMonthlyUsageVisibility();
const intervalEligibilityFields = ["existing_solar", "battery_status", "battery_interest"].map((name) => form?.elements.namedItem(name));
const updateIntervalDataVisibility = () => {
  const [solarField, batteryField, interestField] = intervalEligibilityFields;
  const eligible = solarField?.value === "yes" && batteryField?.value === "no" && interestField?.value === "compare";
  if (intervalDataPanel) intervalDataPanel.hidden = !eligible;
  if (!eligible && intervalDataFile) intervalDataFile.value = "";
};
intervalEligibilityFields.forEach((field) => field?.addEventListener("change", updateIntervalDataVisibility));
updateIntervalDataVisibility();
const summaryKey = "ewm_detailed_check_v2";
const pendingAssessmentKey = "ewm_detailed_assessment_pending_v1";
// Keep only a random submission ID and one-way payload hash; do not store customer details.
let pendingAssessmentMemory = null;
function clearPendingAssessment() {
  pendingAssessmentMemory = null;
  try { sessionStorage.removeItem(pendingAssessmentKey); } catch {}
}
const eventNames = new Set(["detailed_calculator_start", "detailed_calculator_complete", "detailed_calculator_error", "sunspot_selected", "assessment_selected", "calculator_pdf_download"]);
let started = false;
let lastSnapshot = null;
// Retain customer-entered monthly profiles only in memory for the matching downloadable report.
// They are intentionally excluded from CRM and sessionStorage.
let lastReportInput = null;
let lastEstimate = null;
let calculationGeneration = 0;

// A downloadable report must never combine a previous estimate with changed inputs.
// Incrementing the generation also rejects an in-flight response for superseded answers.
function discardEstimateRetainingInputs() {
  lastEstimate = null;
  const pdfButton = document.querySelector("#download-report");
  if (pdfButton) pdfButton.disabled = true;
  const technicalButton = document.querySelector("#download-technical-report");
  if (technicalButton) technicalButton.hidden = true;
  // Prevent website enquiry links from retrieving an outdated result via session storage.
  try { sessionStorage.removeItem(summaryKey); } catch {}
}
function invalidateComparison() {
  calculationGeneration += 1;
  lastSnapshot = null;
  lastReportInput = null;
  discardEstimateRetainingInputs();
}

const assessmentContactPreference = assessmentForm?.elements.namedItem("contact_preference");
const assessmentPhone = assessmentForm?.elements.namedItem("phone");
const updateAssessmentPhoneRequirement = () => {
  if (!assessmentContactPreference || !assessmentPhone) return;
  assessmentPhone.required = ["phone", "sms"].includes(assessmentContactPreference.value);
};
assessmentContactPreference?.addEventListener("change", updateAssessmentPhoneRequirement);
updateAssessmentPhoneRequirement();

function parseIntervalCsv(file) {
  if (file.size > 2_000_000) throw new Error("Choose an interval CSV smaller than 2 MB.");
  return file.text().then((text) => {
    const lines = text.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
    if (lines[0]?.trim().toLowerCase() !== "timestamp,grid_import_kwh,solar_export_kwh") throw new Error("Use the CSV header timestamp,grid_import_kwh,solar_export_kwh.");
    const rows = [];
    let prior = null;
    let intervalMs = null;
    let exportTotal = 0;
    for (let index = 1; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (!line) continue;
      const fields = line.split(",");
      if (fields.length !== 3 || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(fields[0].trim())) throw new Error(`Interval row ${index + 1} needs a timezone-qualified timestamp and two kWh values.`);
      const timestamp = Date.parse(fields[0].trim());
      const gridImport = Number(fields[1]);
      const solarExport = Number(fields[2]);
      if (!Number.isSafeInteger(timestamp) || !Number.isFinite(gridImport) || !Number.isFinite(solarExport) || gridImport < 0 || solarExport < 0) throw new Error(`Interval row ${index + 1} contains an invalid timestamp or kWh value.`);
      if (prior !== null) {
        const difference = timestamp - prior;
        if (intervalMs === null) {
          if (difference !== 900000 && difference !== 1800000) throw new Error("The CSV must contain continuous 15- or 30-minute readings with no gaps or duplicates.");
          intervalMs = difference;
        } else if (difference !== intervalMs) throw new Error("The CSV must contain continuous 15- or 30-minute readings with no gaps or duplicates.");
      }
      prior = timestamp;
      exportTotal += solarExport;
      rows.push([timestamp, gridImport, solarExport]);
      if (rows.length > 35520) throw new Error("The CSV contains more than 370 days of readings.");
    }
    const coverageDays = intervalMs ? rows.length * intervalMs / 86400000 : 0;
    if (!intervalMs || coverageDays < 300 || coverageDays > 370) throw new Error("Use at least 300 days and no more than 370 days of complete interval data.");
    const annualizedExports = exportTotal * 365.25 / coverageDays;
    const enteredExports = Number(form.elements.namedItem("existing_pv_export_kwh")?.value);
    if (Number.isFinite(enteredExports) && Math.abs(annualizedExports - enteredExports) > Math.max(100, enteredExports * 0.2)) throw new Error("The CSV’s annualized solar exports do not align with the annual export value entered. Check that both cover the same site and a comparable year.");
    return rows;
  });
}

// Optional reporting must not change the result of a business operation.
const reportSafely = (operation) => {
  try { Promise.resolve(operation()).catch(() => {}); } catch {}
};
const track = (name) => {
  if (!eventNames.has(name)) return;
  if (name === "detailed_calculator_complete") reportSafely(() => window.EWMAnalytics?.trackAction?.("calculator_result"));
  if (name === "calculator_pdf_download") reportSafely(() => window.EWMAnalytics?.trackAction?.("pdf_generated"));
  reportSafely(() => {
    const eventId = globalThis.crypto?.randomUUID?.();
    return fetch("/api/analytics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event_name: name, event_id: eventId }), keepalive: true });
  });
};
const money = (n) => Number(n).toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const number = (n) => Number(n).toLocaleString("en-AU", { maximumFractionDigits: 0 });
const node = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const range = (values, formatter = money) => Array.isArray(values) ? `${formatter(values[0])}–${formatter(values[1])}` : "Not available";
const eventTable = (rows, headings) => {
  const wrap = node("div", undefined, "table-scroll");
  const table = node("table");
  const head = node("thead");
  const hrow = node("tr");
  headings.forEach((heading) => hrow.append(node("th", heading)));
  head.append(hrow);
  const body = node("tbody");
  rows.forEach((row) => {
    const tr = node("tr");
    row.forEach((cell) => tr.append(node("td", String(cell))));
    body.append(tr);
  });
  table.append(head, body);
  wrap.append(table);
  return wrap;
};

function officialLink(label, url) {
  let parsed;
  try { parsed = new URL(url); } catch { return node("span", label); }
  if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".gov.au")) return node("span", label);
  const anchor = document.createElement("a");
  anchor.href = parsed.href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.textContent = label;
  return anchor;
}

function renderOfficialIncentives(container, guidance) {
  if (!guidance) return;
  container.append(node("h3", "Government incentives — official checks"));
  container.append(node("p", `Postcode ${guidance.postcode || "not supplied"} · property category ${guidance.property_type} · sources reviewed ${guidance.reviewed_on}. No incentive value is guaranteed or deducted from the calculator price.`, "micro"));
  for (const item of [guidance.solar_stcs, guidance.mid_scale_solar, guidance.battery_program, guidance.state_and_local].filter(Boolean)) {
    const paragraph = node("p", `${item.title}: ${item.message} `);
    const sources = Array.isArray(item.official_sources) && item.official_sources.length
      ? item.official_sources
      : [{ label: "Check official details", url: item.source_url }];
    sources.forEach((source, index) => {
      if (index) paragraph.append(document.createTextNode(" · "));
      paragraph.append(officialLink(source.label || "Official details", source.url));
    });
    container.append(paragraph);
  }
}

function renderEstimate(estimate, input) {
  report.replaceChildren();
  if (estimate.status === "limited") {
    report.append(node("h2", estimate.baseline_only ? "Your commercial bill baseline" : "A site-specific comparison is needed"));
    report.append(node("p", estimate.message, "baseline-answer"));
    if (estimate.baseline_only) {
      report.append(eventTable([
        ["Annual bill supplied", money(estimate.annual_bill_aud)],
        ["Billed annual electricity use", `${number(estimate.annual_usage_range_kwh?.[0])} kWh`],
        ["Bill reconstructed from entered rates", money(estimate.modeled_bill_from_usage_aud)],
        ["Difference to supplied bill", money(estimate.baseline_difference_aud)],
      ], ["Commercial bill check", "Amount"]));
      report.append(node("p", estimate.baseline_reconciliation, "micro"));
    }
    report.append(node("p", "This calculator has not produced savings, system sizes or payback for this case. You can ask Mark to review the bill or use the independent SunSPOT tool below."));
    renderOfficialIncentives(report, estimate.incentives);
    document.querySelector("#download-report").disabled = !window.EWMEnergySnapshotPDF?.download;
    const technicalButton = document.querySelector("#download-technical-report");
    if (technicalButton) technicalButton.hidden = true;
    return;
  }

  report.append(node("p", "INDICATIVE COMPARISON · " + estimate.model_version, "eyebrow"));
  report.append(node("h2", "Your bill and solar options"));
  const optionA = estimate.scenarios?.find((item) => item.name === "Solar option A");
  const answers = node("section", undefined, "headline-answer-block");
  answers.setAttribute("aria-label", "Four key estimate answers");
  answers.append(node("h3", "Four key answers"));
  const answerGrid = node("div", undefined, "headline-answer-grid");
  const answerCard = (label, value, note) => {
    const card = node("article", undefined, "headline-answer-card");
    card.append(node("span", label), node("strong", value), node("p", note, "micro"));
    return card;
  };
  const savings = optionA?.annual_savings_range_aud;
  const billDays = Number(input?.bill_days);
  const savingsNote = Array.isArray(savings) && Number.isFinite(billDays) && billDays > 0
    ? `About ${range(savings.map((value) => value * billDays / 365.25))} per ${billDays}-day bill; indicative.`
    : "Solar option A; indicative annual range before site checks.";
  const incentiveNote = estimate.incentives?.mid_scale_solar
    ? "A conditional business/farm pathway may apply to qualifying 100 kW–1 MW projects. Check current rules; no amount is confirmed or deducted."
    : "Check the official pathways below; eligibility and amounts are not confirmed, and no value is deducted.";
  answerGrid.append(
    answerCard("Estimated annual bill savings", optionA ? range(savings) : "Not available", savingsNote),
    answerCard("Likely solar size", optionA ? (optionA.total_system_size_kw ? `+${optionA.size_kw} kW (about ${optionA.total_system_size_kw} kW total)` : `${optionA.size_kw} kW`) : "Not available", optionA?.total_system_size_kw ? "Indicative additional capacity beyond your existing system." : "Indicative Solar option A; confirm with site details."),
    answerCard("Indicative installed purchase price", optionA ? range(optionA.installed_cost_range_aud) : "Not available", "AUD; benchmark includes GST. Not an installer quote."),
    answerCard("Possible government incentives", estimate.incentives?.headline || "Check official programs", incentiveNote),
  );
  answers.append(answerGrid);
  report.append(answers);
  report.append(node("p", optionA?.remaining_bill_range_aud
    ? `Estimated remaining annual bill after Solar option A: ${range(optionA.remaining_bill_range_aud)}.`
    : "Estimated remaining annual bill after solar: not available for this case.", "baseline-answer"));
  report.append(node("p", `Annual bill baseline: ${money(estimate.annual_bill_aud)} AUD · estimated use: ${range(estimate.annual_usage_range_kwh, (v) => `${number(v)} kWh`)} · local solar resource: ${number(estimate.resource.annual_kwh_per_kw)} kWh per kW/year` , "baseline-answer"));
  report.append(node("p", estimate.baseline_reconciliation));
  report.append(node("p", `PVGIS monthly solar-resource variation is included in the generation profile below. ${estimate.assumptions?.monthly_load_profile_assumption === "customer_entered_monthly_grid_import_profile" ? "Savings match the generation profile against your entered monthly grid-import usage for the last 12 months. Tariff seasonality is still not measured, so this is not a monthly bill forecast." : "Savings match generation against an even monthly share of annual use because customer seasonality was not supplied. This is not a monthly bill forecast."}`, "micro"));
  if (typeof input.future_loads === "string" && input.future_loads.trim()) {
    report.append(node("p", `Future load note for your personal assessment: ${input.future_loads.trim().slice(0, 600)}. It is not included in the current-use, bill or savings calculation.`, "micro"));
  }
  if (input.existing_solar === "yes") {
    report.append(node("p", `Incremental comparison: current ${input.existing_pv_size_kw} kW system, ${number(Number(input.existing_pv_generation_kwh))} kWh reported generation and ${number(Number(input.existing_pv_export_kwh))} kWh reported exports. Option sizes show additional PV plus estimated total system size.`, "micro"));
  }
  if (estimate.baseline_difference_aud !== null && !Array.isArray(estimate.modeled_bill_range_aud)) {
    report.append(node("p", `Bill-to-tariff check: supplied bill differs from the simple usage-and-tariff baseline by ${money(Math.abs(estimate.baseline_difference_aud))}. Check for credits, time-of-use, other charges or bill-period differences before relying on the range.`, "micro"));
  }
  if (Array.isArray(estimate.modeled_bill_range_aud)) {
    report.append(node("p", `Existing-solar bill reconciliation: reconstructed current annual bill ${range(estimate.modeled_bill_range_aud)}, with existing export credits deducted. Difference from your supplied bill: ${range(estimate.baseline_difference_range_aud)}. Other charges and credits may explain the difference.`, "micro"));
  }

  const scenarioRows = estimate.scenarios.map((scenario) => {
    const cumulative = scenario.cashflows_10_years?.at(-1)?.cumulative;
    const tenYearOutcome = Number.isFinite(cumulative) ? money(cumulative) : "Not available";
    if (scenario.status === "baseline") return [scenario.name, "Current supply", money(scenario.annual_bill_aud), "—", "—", "—", "—", tenYearOutcome];
    const sizeLabel = scenario.total_system_size_kw ? `+${scenario.size_kw} kW (total ${scenario.total_system_size_kw} kW)` : `${scenario.size_kw} kW`;
    return [scenario.name, sizeLabel, range(scenario.remaining_bill_range_aud), range(scenario.annual_savings_range_aud), range(scenario.installed_cost_range_aud), range(scenario.simple_payback_range_years, (v) => v === null ? "Not estimated" : `${v} years`), range(scenario.generation_range_kwh, (v) => `${number(v)} kWh`), tenYearOutcome];
  });
  report.append(node("h3", "Three paths to compare"));
  report.append(eventTable(scenarioRows, ["Option", "Size", "Annual bill after solar", "Annual bill saving", "Indicative net upfront cost", "Payback", "Generation", "10-year net outcome"]));
  const seasonalA = estimate.scenarios.find((scenario) => scenario.name === "Solar option A")?.monthly_generation_range_kwh;
  const seasonalB = estimate.scenarios.find((scenario) => scenario.name === "Solar option B")?.monthly_generation_range_kwh;
  if (seasonalA?.length === 12 && seasonalB?.length === 12) {
    report.append(node("h3", "Seasonal solar generation profile"));
    report.append(eventTable(seasonalA.map((month, index) => [month.month, `${number(month.low_kwh)}–${number(month.high_kwh)} kWh`, `${number(seasonalB[index].low_kwh)}–${number(seasonalB[index].high_kwh)} kWh`]), ["Month", "Solar option A", "Solar option B"]));
    report.append(node("p", "Monthly generation uses the postcode PVGIS resource series, with the same annual yield uncertainty range as the estimate. Savings are matched to an even monthly share of annual use because actual seasonal customer use is not supplied. This is not a monthly bill prediction; roof direction, shade and system limits can change production.", "micro"));
  }
  const flowOptions = estimate.scenarios.filter((scenario) => scenario.status === "estimate" && Number.isFinite(scenario.mid_generation_kwh));
  if (flowOptions.length) {
    const flow = node("section", undefined, "energy-flow-explainer");
    flow.append(node("h3", "Where the solar value comes from"));
    flow.append(node("p", "The calculator forms two indicative sizes from your annual-use range, selected daytime/evening use pattern and local solar resource. Option A is the smaller comparison; option B explores a somewhat larger system. These are screening sizes, not a roof or electrical design."));
    flow.append(eventTable(flowOptions.map((scenario) => [
      scenario.name,
      `${number(scenario.mid_generation_kwh)} kWh`,
      `${number(scenario.mid_direct_use_kwh)} kWh`,
      `${number(scenario.mid_export_kwh)} kWh`,
    ]), ["Solar option", "Estimated generation", "Used at home", "Sent to grid"]));
    const tariffRange = estimate.assumptions?.input_tariff_range_aud_per_kwh;
    const fitRange = estimate.assumptions?.feed_in_range_aud_per_kwh;
    const cents = (values) => Array.isArray(values) ? `${(values[0] * 100).toFixed(1)}–${(values[1] * 100).toFixed(1)}¢/kWh` : "your entered rate or a broad estimate";
    flow.append(node("p", `Solar used while it is being generated can reduce electricity bought at about ${cents(tariffRange)}. Extra generation sent to the grid earns the feed-in rate, about ${cents(fitRange)} here. Export credits are often lower than the value of avoiding a purchase, so a larger system does not automatically create savings in proportion to its size.`));
    if (estimate.assumptions?.monthly_import_tariff_profile_used) flow.append(node("p", "This comparison uses the 12 effective import rates and matching monthly grid-import profile supplied from bills. The annual bill shown above is annualized from the selected bill period; seasonal export rates and other charges are not modeled.", "micro"));
    flow.append(node("p", "The annual model estimates when energy is used; it does not have your half-hourly usage. A complete bill, retailer tariff, interval data, roof direction and shade, export limit, and current inverter details can improve a personal review. Shifting flexible use into sunny hours, comparing a smaller system, checking another tariff, waiting or making no change may also be sensible."));
    report.append(flow);
  }

  const sensitivityValue = (scenario, dimension) => {
    const values = (scenario.investment_sensitivity || []).filter((row) => row.dimension === dimension).map((row) => money(row.year_10_net_outcome_aud));
    return values.length === 3 ? values.join(" / ") : "Not available";
  };
  const sensitivityRows = estimate.scenarios.filter((scenario) => scenario.status === "estimate").map((scenario) => [
    scenario.name,
    sensitivityValue(scenario, "import_tariff_growth"),
    sensitivityValue(scenario, "self_consumption"),
    sensitivityValue(scenario, "annual_maintenance_rate"),
    sensitivityValue(scenario, "annual_feed_in_tariff_change"),
  ]);
  report.append(node("h3", "Ten-year investment sensitivity"));
  report.append(eventTable(sensitivityRows, ["Solar option", "Tariff growth 0% / 2% / 4%", "Self-use −10 / base / +10 pp", "Maintenance 0% / 0.5% / 1%", "Annual feed-in change 0% / −2% / −4%"]));
  report.append(node("p", "Each triplet changes one assumption at a time: import-tariff growth; self-consumption share by 10 percentage points around the midpoint assumption (bounded by annual use and 0–100%); annual maintenance as a share of midpoint installed cost; or annual feed-in tariff change. Other assumptions stay at midpoint. Generation degrades 0.5% yearly. Any replacement cost and year you entered are included in cashflow; unknown replacements, finance and tax are excluded. This is illustrative, not a forecast, and is undiscounted.", "micro"));
  report.append(node("p", "Solar savings and payback are broad estimates. Simple payback is installed price divided by first-year savings and does not include later maintenance or replacement; the ten-year cashflow includes any replacement cost and year you entered. Roof orientation, shade, export limits, interval load, actual installer pricing, financing and future tariff changes have not been checked. The installed-price benchmark includes GST; advertised market prices may already reflect federal certificate discounting, and no separate certificate discount is added. No state or local incentive is included." , "micro"));

  for (const scenario of estimate.scenarios.filter((item) => item.cashflows_10_years)) {
    const name = scenario.status === "baseline" ? "No-change bill path" : `${scenario.name} 10-year indicative cashflow`;
    report.append(node("h3", name));
    report.append(eventTable(scenario.cashflows_10_years.map((row) => [row.year, row.annual_bill_aud === null ? "Not available" : money(row.annual_bill_aud), row.bill_after_solar_aud === null ? "Not available" : money(row.bill_after_solar_aud), money(row.bill_saving), money(row.maintenance), money(row.replacement_cost || 0), money(row.net_cashflow), money(row.cumulative)]), ["Year", "Bill before", "Bill after solar", "Bill saving", "Maintenance", "Replacement", "Net cashflow", "Cumulative"]));
  }

  const battery = estimate.battery;
  report.append(node("h3", "Optional battery comparison"));
  if (battery.status === "indicative_energy_comparison") {
    report.append(node("p", `${battery.usable_capacity_kwh} kWh usable battery compared with ${battery.reference_scenario_label || "solar option A"}: incremental annual bill savings ${range(battery.incremental_annual_savings_range_aud)}.`, "baseline-answer"));
    if (battery.installed_cost_aud) report.append(node("p", `Entered battery quote: ${money(battery.installed_cost_aud)}; annual maintenance allowance: ${money(battery.annual_maintenance_cost_assumption_aud)} (0.5% of quote). Simple payback uses first-year savings after this allowance and excludes replacement costs: ${range(battery.simple_incremental_payback_years, (v) => v === null ? "Not estimated" : `${v} years`)}.`));

    if (battery.incremental_ten_year_sensitivity?.length && battery.incremental_cashflows_10_years?.length === 11) {
      report.append(node("h4", "Battery increment: ten-year outcomes after quote, assumed maintenance and entered replacement"));
      report.append(eventTable(battery.incremental_ten_year_sensitivity.map((row) => [`${number(row.annual_import_tariff_growth * 100)}% import-tariff growth`, money(row.year_10_incremental_outcome_aud)]), ["Illustrative assumption", "After quote, maintenance and entered replacement"]));
      if (battery.incremental_feed_in_sensitivity?.length) report.append(eventTable(battery.incremental_feed_in_sensitivity.map((row) => [`${number(row.annual_feed_in_tariff_change * 100)}% annual feed-in change`, money(row.year_10_incremental_outcome_aud)]), ["Illustrative assumption", "After quote, maintenance and entered replacement"]));
      report.append(node("p", `This comparison adds the battery to ${battery.reference_scenario_label || "the same solar option A"}. It subtracts the entered battery quote and includes estimated bill savings; battery value varies with import-tariff growth and feed-in tariff change. The ten-year cashflow includes an illustrative annual maintenance allowance of 0.5% of the entered quote and any replacement cost and year you entered. Unentered replacements, finance, tax and actual capacity fade are not modelled.`, "micro"));
      report.append(eventTable(battery.incremental_cashflows_10_years.map((row) => [row.year, money(row.capital_cost_aud), money(row.bill_saving_aud), money(row.maintenance_cost_aud), money(row.replacement_cost_aud), money(row.net_cashflow_aud), money(row.cumulative_aud)]), ["Year", "Battery capital", "Bill savings", "Maintenance", "Replacement", "Net cashflow", "Cumulative"]));
    }
    report.append(node("p", battery.message));
    if (battery.potential_stcs) {
      const dateLabel = battery.potential_stcs.date_basis === "planned_install_date_entered"
        ? `entered planned installation date ${battery.potential_stcs.date}`
        : `calculator-date assumption ${battery.potential_stcs.date} because no install date was entered`;
      const factorLabel = Number.isFinite(battery.potential_stcs.factor)
        ? `Published factor ${battery.potential_stcs.factor} STCs per eligible kWh; capacity taper applied.`
        : "No published factor is available for this date.";
      report.append(node("p", `Potential certificate schedule estimate for ${dateLabel}: ${battery.potential_stcs.estimated_stcs ?? "schedule unavailable"} STCs (${battery.potential_stcs.status}). ${factorLabel} This is not a confirmed entitlement or dollar discount.`));
      report.append(node("p", battery.potential_stcs.eligibility_note || "Eligibility has not been confirmed."));
      if (battery.potential_stcs.eligibility_source_url) report.append(officialLink("Check CER battery eligibility", battery.potential_stcs.eligibility_source_url));
      if (battery.potential_stcs.clearing_house_reference_value_aud_ex_gst !== null && battery.potential_stcs.clearing_house_reference_value_aud_ex_gst !== undefined) {
        report.append(node("p", `At the Clean Energy Regulator's fixed clearing-house price of ${money(battery.potential_stcs.clearing_house_reference_price_aud_ex_gst)} per STC, the indicative ceiling reference is ${money(battery.potential_stcs.clearing_house_reference_value_aud_ex_gst)} excluding GST. Open-market prices vary; this is not a guaranteed customer discount and is not deducted from the published battery price reference.`));
      }
    }
  } else {
    report.append(node("p", battery.message || "No battery comparison was requested."));
  }
  const priceReference = battery.market_price_reference;
  if (priceReference) {
    const note = `${priceReference.interpolation_used ? "Interpolated between published capacity points; " : ""}published national installed averages: battery-only ${money(priceReference.battery_only_installed_average_aud)} or with inverter ${money(priceReference.with_inverter_installed_average_aud)} (${priceReference.price_month}; source updated ${priceReference.source_updated_at}). Includes GST and the federal battery rebate as reported by the source; do not deduct the rebate again. Battery-only assumes a compatible inverter. Meter work and difficult-site extras may cost more. This is not a quote or a price range.`;
    report.append(node("p", note, "micro"));
    const sourceLink = document.createElement("a");
    sourceLink.href = priceReference.source_url;
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener noreferrer";
    sourceLink.textContent = priceReference.source;
    report.append(sourceLink);
  }
  renderOfficialIncentives(report, estimate.incentives);
  report.append(node("p", `Solar resource: ${estimate.resource.source}. Postcode ${estimate.postcode} uses an ABS postal-area centre, not a property address. Prices and system assumptions are indicative. This estimate is not financial, electrical or installation advice.`, "micro"));
  document.querySelector("#download-report").disabled = false;
  const technicalButton = document.querySelector("#download-technical-report");
  if (technicalButton) technicalButton.hidden = false;
}

// This is the primary customer document. It gives a useful, honest answer
// even when the detailed calculation is limited to a bill-only check.
async function downloadPdf() {
  if (!lastEstimate || !["estimate", "limited"].includes(lastEstimate.status)) return;
  try {
    if (!window.EWMEnergySnapshotPDF?.download) throw new Error("Snapshot layout component did not load.");
    await window.EWMEnergySnapshotPDF.download({ estimate: lastEstimate, input: inputSnapshot() });
    track("calculator_pdf_download");
  } catch (error) {
    if (errorBox) {
      errorBox.textContent = (error instanceof Error ? error.message : "The snapshot could not be downloaded.")
        + " Your result is still available on this page. Please reload and try again, or ask Mark for a copy.";
      errorBox.hidden = false;
    }
  }
}

// Optional detailed modelling appendix, separate from the three-page snapshot.
function downloadTechnicalPdf() {
  if (!lastEstimate || lastEstimate.status !== "estimate") return;
  if (!window.jspdf?.jsPDF) {
    if (errorBox) {
      errorBox.textContent = "The downloadable PDF component did not load. Reload the calculator and try again; if the problem continues, contact Mark. Your on-screen estimate is still available.";
      errorBox.hidden = false;
    }
    return;
  }
  if (!window.EWMPdfTables?.createRenderer) {
    if (errorBox) {
      errorBox.textContent = "The report layout component did not load. Reload the calculator and try again; your on-screen estimate is still available.";
      errorBox.hidden = false;
    }
    return;
  }
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const margin = 16;
  const width = 210;
  const usable = width - margin * 2;
  const navy = [11, 31, 59];
  const blue = [4, 117, 177];
  const lime = [157, 235, 47];
  const gold = [226, 176, 79];
  const ink = [45, 55, 68];
  const muted = [89, 103, 118];
  const pale = [243, 247, 250];
  const estimate = lastEstimate;
  const input = inputSnapshot();
  const scenarios = estimate.scenarios || [];
  const optionA = scenarios.find((item) => item.name === "Solar option A");
  const optionB = scenarios.find((item) => item.name === "Solar option B");
  const battery = estimate.battery || {};
  const property = estimateProperty(input);
  const preparedDate = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
  const paragraph = (text, x, y, maxWidth = usable, size = 9.5, color = ink, lineGap = 4.5) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(String(text || ""), maxWidth);
    doc.text(lines, x, y);
    return y + lines.length * lineGap;
  };
  const section = (text, y, subtitle = "") => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(...navy);
    doc.text(text, margin, y);
    if (subtitle) paragraph(subtitle, margin, y + 7, usable, 8.5, muted, 4);
  };
  const pageHeader = (kicker, heading, subheading) => {
    doc.setFillColor(...navy);
    doc.rect(0, 0, width, 29, "F");
    doc.setFillColor(...blue);
    doc.roundedRect(margin, 7, 10, 10, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text("EW", margin + 1.5, 13.5);
    doc.setFontSize(10);
    doc.text("ENERGY WITH MARK", margin + 14, 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(215, 226, 237);
    doc.text(kicker.toUpperCase(), margin + 14, 17);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.setTextColor(...navy);
    doc.text(heading, margin, 41);
    if (subheading) paragraph(subheading, margin, 48, usable, 8.5, muted, 4);
  };
  const metricCard = (x, y, cardWidth, label, value, note) => {
    doc.setFillColor(...pale);
    doc.setDrawColor(222, 231, 238);
    doc.roundedRect(x, y, cardWidth, 32, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...blue);
    doc.text(label.toUpperCase(), x + 4, y + 7);
    doc.setFontSize(12);
    doc.setTextColor(...navy);
    const valueLines = doc.splitTextToSize(String(value), cardWidth - 8).slice(0, 2);
    doc.text(valueLines, x + 4, y + 15);
    if (note) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(...muted);
      doc.text(doc.splitTextToSize(String(note), cardWidth - 8).slice(0, 1), x + 4, y + 27);
    }
  };
  const table = window.EWMPdfTables.createRenderer(doc, { pageWidth: width, margin, maxY: 268, headerFill: navy, rowFill: pale, textColor: ink });
  const pair = (label, value, x, y, maxWidth = usable) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...navy);
    doc.text(label, x, y);
    return paragraph(value || "Not entered", x + 39, y, maxWidth - 39, 8.5, ink, 4.1) + 2;
  };

  // Page 1: customer-friendly headline answers and boundaries.
  pageHeader("Free online comparison", "Your energy options at a glance", `${property} · Postcode ${estimate.postcode} · Prepared ${preparedDate} · Model ${estimate.model_version}`);
  doc.setFillColor(255, 248, 233);
  doc.roundedRect(margin, 61, usable, 15, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(117, 77, 12);
  doc.text("INDICATIVE ONLINE ESTIMATE - NOT A PERSONAL BILL REVIEW", margin + 4, 67);
  paragraph("This is a first comparison using the information entered and broad local assumptions. No contact details are needed to download it.", margin + 4, 72, usable - 8, 7.5, [117, 77, 12], 3.7);
  const cardWidth = (usable - 6) / 2;
  metricCard(margin, 83, cardWidth, "Current annual bill baseline", money(estimate.annual_bill_aud), `Estimated annual use ${range(estimate.annual_usage_range_kwh, (v) => `${number(v)} kWh`)}`);
  metricCard(margin + cardWidth + 6, 83, cardWidth, "Starting solar size", optionA ? (optionA.total_system_size_kw ? `+${optionA.size_kw} kW / ${optionA.total_system_size_kw} kW total` : `${optionA.size_kw} kW`) : "Not available", "Indicative option A");
  const pdfBillDays = Number(input?.bill_days);
  const pdfSavingsNote = optionA && Array.isArray(optionA.annual_savings_range_aud) && Number.isFinite(pdfBillDays) && pdfBillDays > 0
    ? `About ${range(optionA.annual_savings_range_aud.map((value) => value * pdfBillDays / 365.25))} per ${pdfBillDays}-day bill; indicative.`
    : "Solar option A; annual range before site checks.";
  metricCard(margin, 121, cardWidth, "Estimated yearly bill savings", optionA ? range(optionA.annual_savings_range_aud) : "Not available", pdfSavingsNote);
  metricCard(margin + cardWidth + 6, 121, cardWidth, "Indicative installed price", optionA ? range(optionA.installed_cost_range_aud) : "Not available", "AUD, GST included in benchmark");
  metricCard(margin, 159, usable, "Possible incentives", estimate.incentives?.headline || "Check official programs", "Eligibility and amounts are not confirmed; no discount is deducted.");
  paragraph(optionA?.remaining_bill_range_aud ? `Estimated remaining annual bill after Solar option A: ${range(optionA.remaining_bill_range_aud)}.` : "Estimated remaining annual bill after solar: not available for this case.", margin, 197, usable, 8.4, ink, 4);
  section("What the estimate can and cannot tell you", 220);
  let pY = paragraph("The model compares keeping your current supply with two indicative solar sizes. Results are ranges, not a quote, system design, recommendation, finance offer or guaranteed saving. A site inspection, roof details, interval usage and installer pricing can change the outcome.", margin, 228, usable, 9, ink, 4.5);
  const reportAccessY = paragraph("A customer can review this report without agreeing to buy. A free personal bill-backed assessment is a separate service and requires a voluntary request.", margin, pY + 3, usable, 9, muted, 4.5);
  const decisionNote = "A smaller option, a tariff review, waiting or making no change can be sensible. The highest-priced option is not automatically best.";
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  const decisionLines = doc.splitTextToSize(decisionNote, usable - 8);
  const decisionHeight = Math.max(13, decisionLines.length * 3.8 + 7);
  let decisionY = reportAccessY + 4;
  if (decisionY + decisionHeight > 274) {
    doc.addPage();
    pageHeader("Free online comparison (continued)", "A careful next step", "There is no need to choose a system from this estimate alone.");
    decisionY = 69;
  }
  doc.setFillColor(255, 248, 233);
  doc.roundedRect(margin, decisionY, usable, decisionHeight, 2, 2, "F");
  paragraph(decisionNote, margin + 4, decisionY + 6, usable - 8, 8.2, [117, 77, 12], 3.8);

  // Page 2: the exact input snapshot and baseline reconciliation.
  doc.addPage();
  pageHeader("01 - Your starting point", "Bill baseline and information used", "The figures below retain the calculator inputs associated with this report.");
  let y = 64;
  y = pair("Property type", property, margin, y);
  y = pair("Postcode", estimate.postcode, margin, y);
  y = pair("Bill amount", input.bill_total ? `${money(Number(input.bill_total))} over ${input.bill_days || "?"} days` : "Not entered", margin, y);
  y = pair("Billed usage", input.kwh_period ? `${number(Number(input.kwh_period))} kWh over the bill period` : "Not entered - usage is inferred from broad tariff assumptions", margin, y);
  y = pair("Tariff type", input.tariff_type || "Not selected", margin, y);
  y = pair("Supply charge", input.daily_supply_charge ? `${money(Number(input.daily_supply_charge))} per day` : "Not entered - a broad benchmark range is used", margin, y);
  y = pair("Energy rates", [input.flat_rate != null && `flat ${(Number(input.flat_rate) * 100).toFixed(1)}c/kWh`, input.peak_rate != null && `peak ${(Number(input.peak_rate) * 100).toFixed(1)}c/kWh`, input.offpeak_rate != null && `off-peak ${(Number(input.offpeak_rate) * 100).toFixed(1)}c/kWh`, input.controlled_rate != null && `controlled ${(Number(input.controlled_rate) * 100).toFixed(1)}c/kWh`, input.fit_rate != null && `feed-in ${(Number(input.fit_rate) * 100).toFixed(1)}c/kWh`].filter(Boolean).join("; ") || "Not fully entered", margin, y);
  if (estimate.assumptions?.monthly_import_tariff_profile_used) y = pair("Seasonal tariff basis", "Solar-used energy is valued using the 12 effective monthly import rates matched to the monthly grid-import profile. The displayed annual bill is annualized from the selected bill period separately; seasonal export rates and other charges are not modeled.", margin, y);
  const profileMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (Array.isArray(input.monthly_usage_kwh) && input.monthly_usage_kwh.length === 12) {
    y = pair("Monthly grid imports", input.monthly_usage_kwh.map((value, index) => `${profileMonths[index]} ${number(Number(value))} kWh`).join("; "), margin, y);
  }
  if (Array.isArray(input.monthly_import_rate_aud_per_kwh) && input.monthly_import_rate_aud_per_kwh.length === 12) {
    y = pair("Monthly effective rates", input.monthly_import_rate_aud_per_kwh.map((value, index) => `${profileMonths[index]} ${(Number(value) * 100).toFixed(2)}c/kWh`).join("; "), margin, y);
  }
  if (input.peak_usage_share_percent != null) y = pair("Peak-period billed usage share", `${input.peak_usage_share_percent}%`, margin, y);
  if (input.controlled_usage_share_percent != null) y = pair("Controlled-load billed usage share", `${input.controlled_usage_share_percent}%`, margin, y);
  if (input.demand_charge_aud_per_kw != null || input.peak_demand_kw != null) y = pair("Demand charge (held unchanged)", `${input.demand_charge_aud_per_kw ?? "?"} AUD/kW/${input.demand_period || "period"} at ${input.peak_demand_kw ?? "?"} kW; no demand saving modeled`, margin, y);
  y = pair("Usage timing", input.usage_timing || "Not entered", margin, y);
  y = pair("Existing solar", input.existing_solar || "Not entered", margin, y);
  if (input.existing_solar === "yes") {
    y = pair("Existing PV capacity", input.existing_pv_size_kw != null ? `${input.existing_pv_size_kw} kW` : "Not entered", margin, y);
    y = pair("Existing annual PV generation", input.existing_pv_generation_kwh != null ? `${number(Number(input.existing_pv_generation_kwh))} kWh` : "Not entered", margin, y);
    y = pair("Existing annual solar exports", input.existing_pv_export_kwh != null ? `${number(Number(input.existing_pv_export_kwh))} kWh` : "Not entered", margin, y);
  }
  y = pair("Battery interest", input.battery_interest || "Not entered", margin, y);
  if (typeof input.future_loads === "string" && input.future_loads.trim()) {
    const futureLoads = input.future_loads.trim().slice(0, 600);
    const wrappedFutureLoads = doc.splitTextToSize(futureLoads, usable - 39);
    const futureLoadsHeight = Math.max(10, wrappedFutureLoads.length * 4.1 + 8);
    if (y + futureLoadsHeight > 210) {
      doc.addPage();
      pageHeader("01 - Your starting point (continued)", "Future load notes", "The note below is retained from your calculator inputs.");
      y = 64;
    }
    y = pair("Future loads (not modeled)", futureLoads, margin, y);
    y = paragraph("These notes are saved with a personal assessment request when you choose to submit one. They are not included in this online estimate.", margin, y + 1, usable, 7.8, muted, 3.8) + 2;
  }
  if (y > 185) {
    doc.addPage();
    pageHeader("01 - Your starting point (continued)", "Bill baseline check", "How the current bill and estimate were reconciled.");
    y = 64;
  }
  y += 5;
  doc.setFillColor(...pale);
  doc.roundedRect(margin, y, usable, 38, 2, 2, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...navy);
  doc.text("Baseline check", margin + 4, y + 7);
  paragraph(estimate.baseline_reconciliation, margin + 4, y + 14, usable - 8, 8.5, ink, 4.1);
  if (estimate.baseline_difference_aud !== null && !Array.isArray(estimate.modeled_bill_range_aud)) {
    paragraph(`Simple bill-to-tariff difference: ${money(Math.abs(estimate.baseline_difference_aud))}. Review bill credits, other charges, tariff periods and bill dates before relying on the comparison.`, margin + 4, y + 27, usable - 8, 8, muted, 3.9);
  }
  if (Array.isArray(estimate.modeled_bill_range_aud)) {
    paragraph(`Existing-solar current-bill reconstruction: ${range(estimate.modeled_bill_range_aud)} after subtracting the existing export-credit range.`, margin + 4, y + 27, usable - 8, 8, muted, 3.9);
  }
  paragraph(`Annual bill baseline: ${money(estimate.annual_bill_aud)}. Estimated annual electricity use: ${range(estimate.annual_usage_range_kwh, (v) => `${number(v)} kWh`)}. Confidence: ${estimate.baseline_confidence || "not stated"}.`, margin, y + 47, usable, 9, ink, 4.5);
  paragraph(estimate.assumptions?.monthly_load_profile_assumption === "customer_entered_monthly_grid_import_profile" ? "PVGIS monthly solar-resource variation is matched to your entered 12-month grid-import profile. Tariff seasonality and monthly bills are not modeled." : "PVGIS monthly solar-resource variation is matched to an even monthly share of annual use. Customer seasonality is not measured, so this is not a monthly bill forecast.", margin, y + 61, usable, 8.5, muted, 4.2);

  // Page 3: structured comparison of no change and two solar alternatives.
  doc.addPage();
  pageHeader("02 - Compare the alternatives", "Three paths, with the same starting bill", "The solar ranges use the same broad annual baseline and local resource; they are not final equipment selections.");
  const optionRows = [
    ["No change", "Keep current supply and equipment", money(0), "No new system", money(estimate.annual_bill_aud), "No purchase", money(0)],
    [optionA?.name || "Solar option A", optionA ? (optionA.total_system_size_kw ? `+${optionA.size_kw} kW (total ${optionA.total_system_size_kw} kW)` : `${optionA.size_kw} kW`) : "Not available", optionA ? range(optionA.annual_savings_range_aud) : "Not available", optionA ? range(optionA.installed_cost_range_aud) : "Not available", optionA ? range(optionA.remaining_bill_range_aud) : "Not available", optionA ? range(optionA.simple_payback_range_years, (v) => v === null ? "Not estimated" : `${v} years`) : "Not available", Number.isFinite(optionA?.cashflows_10_years?.at(-1)?.cumulative) ? money(optionA.cashflows_10_years.at(-1).cumulative) : "Not available"],
    [optionB?.name || "Solar option B", optionB ? (optionB.total_system_size_kw ? `+${optionB.size_kw} kW (total ${optionB.total_system_size_kw} kW)` : `${optionB.size_kw} kW`) : "Not available", optionB ? range(optionB.annual_savings_range_aud) : "Not available", optionB ? range(optionB.installed_cost_range_aud) : "Not available", optionB ? range(optionB.remaining_bill_range_aud) : "Not available", optionB ? range(optionB.simple_payback_range_years, (v) => v === null ? "Not estimated" : `${v} years`) : "Not available", Number.isFinite(optionB?.cashflows_10_years?.at(-1)?.cumulative) ? money(optionB.cashflows_10_years.at(-1).cumulative) : "Not available"],
  ];
  table(margin, 66, [22, 17, 28, 28, 27, 24, 32], ["Path", "Size", "Annual saving", "Installed price", "Bill after solar", "Simple payback", "10-year net outcome"], optionRows, 19, 7.1);
  section("Ten-year investment sensitivity", 153);
  const sensitivityTriplet = (scenario, dimension) => {
    const values = (scenario?.investment_sensitivity || []).filter((row) => row.dimension === dimension).map((row) => money(row.year_10_net_outcome_aud));
    return values.length === 3 ? values.join(" / ") : "Not available";
  };
  const sensitivityRows = [optionA, optionB].map((scenario, index) => [
    scenario?.name || `Solar option ${index ? "B" : "A"}`,
    sensitivityTriplet(scenario, "import_tariff_growth"),
    sensitivityTriplet(scenario, "self_consumption"),
    sensitivityTriplet(scenario, "annual_maintenance_rate"),
    sensitivityTriplet(scenario, "annual_feed_in_tariff_change"),
  ]);
  table(margin, 161, [30, 42, 42, 40, 46], ["Solar option", "Tariff growth 0 / 2 / 4%", "Self-use −10 / base / +10 pp", "Annual maintenance 0 / 0.5 / 1%", "Annual feed-in change 0 / −2 / −4%"], sensitivityRows, 13, 6.8);
  paragraph("Each triplet changes one assumption at a time; other assumptions stay at midpoint. Self-use moves 10 percentage points around the midpoint assumption, bounded by annual use and 0–100%. Annual feed-in tariff change varies independently; generation degrades 0.5% yearly. Any replacement cost and year entered are included; unknown replacements, finance and tax are excluded. Illustrative, not a forecast. Outcomes are undiscounted.", margin, 202, usable, 7.4, muted, 3.6);
  section("How to read the options", 223);
  let optionY = paragraph("Solar savings depend on how much generation is used at the property, the tariff, export limits and installed price. A higher size may generate more electricity while increasing the amount exported at a lower feed-in rate. Simple payback divides installed price by first-year savings and excludes later maintenance or replacements; the 10-year net outcome includes any replacement expense entered. It is undiscounted and excludes unknown replacements, finance and tax.", margin, 231, usable, 8.1, ink, 3.9);
  optionY = paragraph("The installed-price benchmark includes GST. Market prices may already reflect federal certificate treatment; this report does not apply a second certificate discount. No state or local incentive is included.", margin, optionY + 4, usable, 8.8, ink, 4.3);
  optionY = paragraph("Roof orientation, shade, export constraints, inverter limits, interval usage, electrical work, finance and current installer availability have not been confirmed. A real site review may change both system size and cost.", margin, optionY + 4, usable, 8.8, ink, 4.3);


  // Page 4: explain how generation, self-use and exports affect value.
  doc.addPage();
  pageHeader("03 - Energy value", "What happens to the solar energy", "A central annual estimate shows why direct use and exports have different bill value.");
  const flowRows = [optionA, optionB].filter((scenario) => Number.isFinite(scenario?.mid_generation_kwh)).map((scenario) => [
    scenario.name,
    `${scenario.size_kw} kW`,
    `${number(scenario.mid_generation_kwh)} kWh`,
    `${number(scenario.mid_direct_use_kwh)} kWh`,
    `${number(scenario.mid_export_kwh)} kWh`,
  ]);
  table(margin, 67, [34, 23, 39, 39, 39], ["Solar option", "Size", "Generation", "Used at home", "Sent to grid"], flowRows, 13, 7.4);
  section("Why the two sizes are compared", 112);
  let flowY = paragraph("The calculator uses the annual-use range, the selected daytime/evening use pattern and local solar resource to set a smaller option A and a somewhat larger option B. These are screening comparisons; they do not confirm roof fit, panel count, inverter design or export permission.", margin, 120, usable, 8.8, ink, 4.3);
  section("Why using solar at home can be worth more", flowY + 7);
  flowY = paragraph("Electricity used while it is being generated can avoid buying power at your import tariff. Electricity exported to the grid earns your feed-in tariff, which is often lower. If the larger option mainly adds exports, its extra generation may add less bill value than the same amount used at the property.", margin, flowY + 15, usable, 8.8, ink, 4.3);
  flowY = paragraph("This estimate uses annual assumptions and your broad usage-timing answer, not interval-meter data. Running flexible appliances during sunny hours may increase direct use; this report does not promise a particular result.", margin, flowY + 4, usable, 8.8, ink, 4.3);
  section("What can improve confidence", flowY + 7);
  flowY = paragraph("A complete recent bill and retailer plan, interval usage if available, roof direction and shade, export limit, current solar and inverter details, and an installer site review can materially improve a personal assessment. A smaller system, tariff review, waiting or making no change may also be sensible.", margin, flowY + 15, usable, 8.8, ink, 4.3);
  const monthlyA = optionA?.monthly_generation_range_kwh || [];
  const monthlyB = optionB?.monthly_generation_range_kwh || [];
  if (monthlyA.length === 12 && monthlyB.length === 12) {
    const chartTop = Math.min(flowY + 20, 218);
    section("Seasonal generation by month (indicative kWh)", chartTop - 9);
    const chartLeft = margin + 5;
    const chartWidth = usable - 10;
    const columnWidth = chartWidth / 12;
    const maxMonth = Math.max(1, ...monthlyA.map((row, index) => row.high_kwh), ...monthlyB.map((row) => row.high_kwh));
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    monthlyA.forEach((month, index) => {
      const x = chartLeft + index * columnWidth;
      const aHeight = 24 * month.high_kwh / maxMonth;
      const bHeight = 24 * monthlyB[index].high_kwh / maxMonth;
      doc.setFillColor(...blue);
      doc.rect(x + 1, chartTop + 24 - aHeight, columnWidth * 0.34, aHeight, "F");
      doc.setFillColor(...lime);
      doc.rect(x + columnWidth * 0.43, chartTop + 24 - bHeight, columnWidth * 0.34, bHeight, "F");
      doc.setTextColor(...muted);
      doc.text(month.month, x + 1, chartTop + 30);
    });
    doc.setFillColor(...blue); doc.rect(margin + 5, chartTop + 35, 3, 3, "F");
    doc.setTextColor(...ink); doc.text("Option A", margin + 9, chartTop + 38);
    doc.setFillColor(...lime); doc.rect(margin + 34, chartTop + 35, 3, 3, "F");
    doc.setTextColor(...ink); doc.text("Option B", margin + 38, chartTop + 38);
    paragraph(estimate.assumptions?.monthly_load_profile_assumption === "customer_entered_monthly_grid_import_profile" ? "Bars show upper indicative PVGIS monthly yield; matching uses the entered 12-month grid-import profile. Tariff periods and monthly bills are not modeled." : "Bars show upper indicative PVGIS monthly yield. Annual-use matching assumes an even monthly split; actual seasonal customer use is not supplied, so this is not a bill forecast.", margin, chartTop + 45, usable, 7.2, muted, 3.5);
  }

  // Page 4: ten-year modeled cashflows and a visual cumulative comparison.
  doc.addPage();
  pageHeader("04 - Ten-year view", "Indicative cashflow over time", "Cashflows are illustrative comparisons, not forecasts or a promise of recovered capital.");
  const cashA = optionA?.cashflows_10_years || [];
  const cashB = optionB?.cashflows_10_years || [];
  const allCumulative = [...cashA, ...cashB].map((row) => Number(row.cumulative || 0));
  const minCum = Math.min(0, ...allCumulative);
  const maxCum = Math.max(1, ...allCumulative);
  const chartX = margin + 8;
  const chartY = 66;
  const chartW = usable - 16;
  const chartH = 61;
  const xFor = (i) => chartX + i * chartW / 10;
  const yFor = (value) => chartY + chartH - (value - minCum) * chartH / Math.max(1, maxCum - minCum);
  doc.setDrawColor(202, 214, 224);
  for (let i = 0; i <= 4; i++) {
    const gy = chartY + i * chartH / 4;
    doc.line(chartX, gy, chartX + chartW, gy);
  }
  const zeroY = yFor(0);
  doc.setDrawColor(89, 103, 118);
  doc.setLineWidth(0.45);
  doc.line(chartX, zeroY, chartX + chartW, zeroY);
  const drawLine = (rows, color) => {
    if (rows.length < 2) return;
    doc.setDrawColor(...color);
    doc.setLineWidth(1.2);
    for (let i = 1; i < rows.length; i++) {
      doc.line(xFor(i - 1), yFor(Number(rows[i - 1].cumulative || 0)), xFor(i), yFor(Number(rows[i].cumulative || 0)));
    }
  };
  drawLine(cashA, blue);
  drawLine(cashB, gold);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(...muted);
  for (let i = 0; i <= 10; i += 2) doc.text(String(i), xFor(i) - 1, chartY + chartH + 5);
  doc.text("Year", chartX + chartW / 2 - 4, chartY + chartH + 12);
  doc.setFillColor(...blue); doc.rect(margin + 4, 141, 4, 2, "F");
  doc.setFontSize(7.5); doc.text("Solar option A", margin + 10, 143);
  doc.setFillColor(...gold); doc.rect(margin + 47, 141, 4, 2, "F");
  doc.text("Solar option B", margin + 53, 143);
  paragraph("The chart shows cumulative cashflow after system cost, maintenance and any replacement expense entered. Unknown replacement costs, finance, discounting and tax remain excluded; future tariff behavior is represented only by the simple sensitivities.", margin, 152, usable, 8, muted, 4);
  const baseCash = estimate.scenarios.find((scenario) => scenario.status === "baseline")?.cashflows_10_years || [];
  const cashRowsA = Array.from({ length: 11 }, (_, i) => {
    const a = cashA[i] || {};
    const b = cashB[i] || {};
    const baseline = baseCash[i] || {};
    return [i, money(baseline.annual_bill_aud ?? estimate.annual_bill_aud), money(a.bill_after_solar_aud ?? estimate.annual_bill_aud), money(b.bill_after_solar_aud ?? estimate.annual_bill_aud), money(a.bill_saving || 0), money(a.maintenance || 0)];
  });
  const cashRowsB = Array.from({ length: 11 }, (_, i) => {
    const a = cashA[i] || {};
    const b = cashB[i] || {};
    return [i, money(a.replacement_cost || 0), money(b.replacement_cost || 0), money(a.net_cashflow || 0), money(a.cumulative || 0), money(b.cumulative || 0)];
  });
  doc.addPage();
  pageHeader("04 - Ten-year view", "Cashflow details by year", "Annual bills, savings and maintenance are shown at a readable size.");
  const cashTableAEnd = table(margin, 67, [12, 30, 31, 31, 31, 32], ["Year", "No-change bill", "Option A bill", "Option B bill", "Option A saving", "Option A maintenance"], cashRowsA, 12, 8, {
    continuationY: 66,
    onPageBreak: () => pageHeader("04 - Ten-year view (continued)", "Cashflow details by year", "Annual bills, savings and maintenance continue below."),
  });
  paragraph("No-change bill is the annual baseline. Option A and B bill columns are modeled remaining annual bills. Values are rounded from this estimate's calculation snapshot.", margin, cashTableAEnd + 8, usable, 8, muted, 4);
  doc.addPage();
  pageHeader("04 - Ten-year view", "Cumulative cashflow and replacements", "Replacement costs and cumulative outcomes are separated from the annual bill figures.");
  const cashTableBEnd = table(margin, 67, [12, 31, 31, 33, 36, 36], ["Year", "Option A replacement", "Option B replacement", "Option A net flow", "Option A cumulative", "Option B cumulative"], cashRowsB, 12, 8, {
    continuationY: 66,
    onPageBreak: () => pageHeader("04 - Ten-year view (continued)", "Cumulative cashflow and replacements", "Cumulative outcomes continue below."),
  });
  paragraph("Year 0 includes modeled system capital cost. Annual net flow subtracts maintenance and any entered replacement expense. Replacement values include only costs entered. Unknown replacements, finance, discounting and tax remain excluded.", margin, cashTableBEnd + 8, usable, 8, muted, 4);

  // Page 5: battery, incentives, sources, assumptions and next steps.
  doc.addPage();
  pageHeader("05 - Battery, incentives and next steps", "What could change the result", "Use this page to decide what information would make a personal review more useful.");
  section("Optional battery comparison", 67);
  let finalY;
  if (battery.status === "indicative_energy_comparison") {
    finalY = paragraph(`${battery.usable_capacity_kwh} kWh usable battery compared with ${battery.reference_scenario_label || "solar option A"}. Indicative incremental yearly bill savings: ${range(battery.incremental_annual_savings_range_aud)}.`, margin, 75, usable, 9, ink, 4.4);
    finalY = paragraph(battery.installed_cost_aud ? `Entered battery quote: ${money(battery.installed_cost_aud)}. Simple incremental payback (quote divided by first-year savings, excluding replacement and maintenance): ${range(battery.simple_incremental_payback_years, (v) => v === null ? "not estimated" : `${v} years`)}.` : "No battery installer quote was entered, so a battery payback has not been estimated.", margin, finalY + 2, usable, 8.5, ink, 4.2);

    finalY = paragraph(battery.message || "This comparison uses annual assumptions only.", margin, finalY + 2, usable, 8, muted, 3.9);
    if (battery.potential_stcs) {
      const dateLabel = battery.potential_stcs.date_basis === "planned_install_date_entered"
        ? `the entered planned install date ${battery.potential_stcs.date}`
        : `the calculator-date assumption ${battery.potential_stcs.date}; no install date was entered`;
      const factorLabel = Number.isFinite(battery.potential_stcs.factor)
        ? `Published factor ${battery.potential_stcs.factor} STCs per eligible kWh; official capacity taper applied.`
        : "No published factor is available for this date.";
      finalY = paragraph(`Potential STC schedule estimate for ${dateLabel}: ${battery.potential_stcs.estimated_stcs ?? "not available"} certificates, status ${battery.potential_stcs.status}. ${factorLabel} This is not confirmed eligibility and has no dollar value deducted from the price. ${battery.potential_stcs.eligibility_note || "Verify eligibility with the Clean Energy Regulator before relying on this illustration."} Source: ${battery.potential_stcs.eligibility_source_url || "Clean Energy Regulator solar battery eligibility rules"}.`, margin, finalY + 2, usable, 7.7, muted, 3.6);
      if (battery.potential_stcs.clearing_house_reference_value_aud_ex_gst !== null && battery.potential_stcs.clearing_house_reference_value_aud_ex_gst !== undefined) {
        finalY = paragraph(`At the Clean Energy Regulator's fixed clearing-house price of ${money(battery.potential_stcs.clearing_house_reference_price_aud_ex_gst)} per STC, the indicative ceiling reference is ${money(battery.potential_stcs.clearing_house_reference_value_aud_ex_gst)} excluding GST. Open-market prices vary; this is not a guaranteed customer discount and is not deducted from the published battery price reference. Source: ${battery.potential_stcs.clearing_house_reference_url}.`, margin, finalY + 2, usable, 7.7, muted, 3.8);
      }
    }
  } else {
    finalY = paragraph(battery.message || "No battery comparison was requested.", margin, 75, usable, 8.8, ink, 4.3);
  }
  const priceReference = battery.market_price_reference;
  if (priceReference) finalY = paragraph(`${priceReference.interpolation_used ? "Interpolated between published capacity points; " : ""}Published national installed average (${priceReference.price_month}): battery-only ${money(priceReference.battery_only_installed_average_aud)} or with inverter ${money(priceReference.with_inverter_installed_average_aud)}. Includes GST and the federal battery rebate as reported by ${priceReference.source}; do not deduct it again. Battery-only assumes a compatible inverter. Meter work and difficult-site extras may cost more. This is not a quote or price range. Source updated ${priceReference.source_updated_at}: ${priceReference.source_url}.`, margin, finalY + 2, usable, 7.8, muted, 3.8);
  finalY += 8;
  section("Incentives and pricing", finalY);
  const incentiveGuidance = estimate.incentives;
  finalY = paragraph("No federal, state, territory or local incentive amount is confirmed or deducted from the calculator price. Use the official pathways on the next page to check current eligibility and possible value before relying on a program.", margin, finalY + 8, usable, 8.2, ink, 4);
  if (battery.incremental_ten_year_sensitivity?.length && battery.incremental_cashflows_10_years?.length === 11) {
    doc.addPage();
    pageHeader("06 - Battery increment", "What the battery adds over time", `This is the incremental comparison against ${battery.reference_scenario_label || "the same solar-only option A"}.`);
    paragraph(`Entered battery quote: ${money(battery.installed_cost_aud)}. Estimated first-year incremental bill savings before maintenance: ${money(battery.incremental_annual_savings_mid_aud)}; annual maintenance allowance: ${money(battery.annual_maintenance_cost_assumption_aud)}. Simple payback range after maintenance: ${range(battery.simple_incremental_payback_years, (v) => v === null ? "not estimated" : `${v} years`)}.`, margin, 66, usable, 8.8, ink, 4.2);
    const sensitivityValues = [0, 0.02, 0.04].map((rate) => {
      const row = battery.incremental_ten_year_sensitivity.find((item) => item.annual_import_tariff_growth === rate);
      return row ? money(row.year_10_incremental_outcome_aud) : "Not available";
    });
    table(margin, 85, [70, 36, 36, 38], ["10-year outcome after quote, maintenance and entered replacement", "0%", "2%", "4%"], [["Net outcome", ...sensitivityValues]], 13, 7.2);
    const feedInSensitivityValues = [0, -0.02, -0.04].map((change) => {
      const row = battery.incremental_feed_in_sensitivity?.find((item) => item.annual_feed_in_tariff_change === change);
      return row ? money(row.year_10_incremental_outcome_aud) : "Not available";
    });
    table(margin, 103, [70, 36, 36, 38], ["Outcome under annual feed-in change", "0%", "−2%", "−4%"], [["Net outcome", ...feedInSensitivityValues]], 13, 7.2);
    paragraph("Import-tariff growth changes the avoided purchase price. Feed-in tariff change varies the export opportunity cost independently. A 0.5% annual energy-degradation proxy is applied. An illustrative 0.5% annual maintenance allowance on the quote and any replacement cost and year entered are included; unknown replacements, finance, tax and actual capacity fade remain excluded.", margin, 123, usable, 8, muted, 3.9);
    table(margin, 151, [13, 21, 24, 24, 24, 25, 33], ["Year", "Battery capital", "Bill saving", "Maintenance", "Replacement", "Net flow", "Cumulative"], battery.incremental_cashflows_10_years.map((row) => [row.year, money(row.capital_cost_aud), money(row.bill_saving_aud), money(row.maintenance_cost_aud || 0), money(row.replacement_cost_aud || 0), money(row.net_cashflow_aud), money(row.cumulative_aud)]), 10, 7.2, { continuationY: 66, onPageBreak: () => pageHeader("06 - Battery increment (continued)", "Battery cashflow", "Annual battery comparison values continue below.") });
  }
  doc.addPage();
  pageHeader("07 - Official support pathways", "Check possible incentives", `Postcode ${estimate.postcode} · property category ${estimate.property_type} · sources reviewed ${incentiveGuidance?.reviewed_on || "date unavailable"}`);
  let incentiveY = 69;
  if (incentiveGuidance) {
    const guidanceItems = [incentiveGuidance.solar_stcs, incentiveGuidance.mid_scale_solar, incentiveGuidance.battery_program, incentiveGuidance.state_and_local].filter(Boolean);
    for (const [index, item] of guidanceItems.entries()) {
      const estimatedItemHeight = 31 + Math.ceil(item.message.length / 110) * 4.2;
      if (incentiveY + estimatedItemHeight > 268) {
        doc.addPage();
        pageHeader("07 - Official support pathways (continued)", "Check possible incentives", `Additional official pathways · item ${index + 1} of ${guidanceItems.length}`);
        incentiveY = 69;
      }
      section(item.title, incentiveY);
      incentiveY = paragraph(item.message, margin, incentiveY + 8, usable, 8.7, ink, 4.2);
      const sourceList = Array.isArray(item.official_sources) && item.official_sources.length
        ? item.official_sources.map((source) => `${source.label}: ${source.url}`).join(" | ")
        : item.source_url;
      incentiveY = paragraph(`Official source${item.official_sources?.length > 1 ? "s" : ""}: ${sourceList}`, margin, incentiveY + 2, usable, 7.5, blue, 3.8);
      incentiveY += 7;
    }
  }
  const writeDisclosureParagraph = (text, y, size, color, lineGap) => {
    const lines = doc.splitTextToSize(String(text || ""), usable);
    if (y + lines.length * lineGap + 2 > 268) {
      doc.addPage();
      pageHeader("07 - Official support pathways (continued)", "Sources and practical next steps", "Additional assumptions and owner-reviewed follow-up options.");
      y = 69;
    }
    return paragraph(text, margin, y, usable, size, color, lineGap);
  };
  finalY = incentiveY + 4;
  if (finalY + 38 > 268) {
    doc.addPage();
    pageHeader("07 - Official support pathways (continued)", "Method, sources and limits", "How the estimate was prepared and what remains unverified.");
    finalY = 69;
  } else {
    section("Method, sources and limits", finalY);
    finalY += 8;
  }
  finalY = writeDisclosureParagraph(`Local solar resource: ${estimate.resource.source}. The postcode uses an ABS postal-area centre, not the exact property. The model uses annual generation and self-use ranges; it applies a simple 0.5% annual generation degradation, 2% tariff growth and annual maintenance equal to 0.5% of midpoint system cost in the ten-year cashflow.`, finalY, 8, ink, 3.9) + 3;
  finalY = writeDisclosureParagraph("Any solar or battery replacement cost and year entered is included in the relevant ten-year cashflow. Replacement costs not entered, discount rates, finance, tax, detailed time-of-use demand, inverter/export constraints, roof survey, shade, electrical upgrades and an installer quote are not modelled. Potential savings may be lower or higher; actual outcomes depend on the property and tariff.", finalY, 8, ink, 3.9) + 7;
  const nextStepText = "To improve confidence, use a complete recent electricity bill, interval usage if available, current solar equipment details, roof/site photos and a qualified site inspection. You can request a free personal bill-backed assessment or ask a question; neither this estimate nor receiving a proposal requires a purchase.";
  const generatedText = "Generated in your browser. Downloading does not save your estimate to Energy With Mark. Questions: mark@energywithmark.com.au";
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.3);
  const nextStepLines = doc.splitTextToSize(nextStepText, usable);
  doc.setFontSize(7.5);
  const generatedLines = doc.splitTextToSize(generatedText, usable);
  const nextStepBlockHeight = 8 + nextStepLines.length * 4.1 + 3 + generatedLines.length * 3.8 + 4;
  if (finalY + nextStepBlockHeight > 268) {
    doc.addPage();
    pageHeader("07 - Official support pathways (continued)", "A practical next step", "The estimate remains useful without making a purchase or contacting Mark.");
    finalY = 69;
  } else {
    section("A practical next step", finalY);
    finalY += 8;
  }
  finalY = writeDisclosureParagraph(nextStepText, finalY, 8.3, ink, 4.1) + 3;
  writeDisclosureParagraph(generatedText, finalY, 7.5, muted, 3.8);

  // Brand-consistent running footer and page numbers.
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.setDrawColor(220, 229, 236);
    doc.line(margin, 282, width - margin, 282);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...muted);
    doc.text("Energy With Mark | Indicative estimate | No purchase obligation", margin, 287);
    doc.text(`Page ${page} of ${pageCount}`, width - margin, 287, { align: "right" });
  }
  try {
    const pdfBytes = new Uint8Array(doc.output("arraybuffer"));
    const pdfHeader = String.fromCharCode(...pdfBytes.subarray(0, 5));
    if (pdfBytes.byteLength < 8 || pdfHeader !== "%PDF-") throw new Error("Generated report is not a valid PDF");
    const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });
    const objectUrl = URL.createObjectURL(pdfBlob);
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = `energy-with-mark-estimate-${lastEstimate.postcode}.pdf`;
    downloadLink.hidden = true;
    document.body.append(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  } catch {
    window.print();
    return;
  }
  track("calculator_pdf_download");
}

function inputSnapshot() { return lastReportInput || lastSnapshot || {}; }
function estimateProperty(data) { return ({ home: "House", apartment: "Apartment or unit", business: "Business", farm: "Farm", community: "Club or community site" })[data.property_type] || "Property"; }

const quick = (() => { try { return JSON.parse(sessionStorage.getItem("ewm_quick_check_v1") || "null"); } catch { return null; } })();

function resolveAssessmentPropertySector(propertyType, preferredSector) {
  const compatible = {
    home: ["residential"],
    apartment: ["apartment"],
    business: ["small_business", "commercial", "manufacturing"],
    farm: ["farm_rural"],
    community: ["sporting", "community", "public_facility"],
    multi_site: ["multi_site"],
    other: ["other"],
  };
  const defaults = {
    home: "residential",
    apartment: "apartment",
    business: "small_business",
    farm: "farm_rural",
    community: "community",
    multi_site: "multi_site",
    other: "other",
  };
  return compatible[propertyType]?.includes(preferredSector)
    ? preferredSector
    : defaults[propertyType] || "";
}
if (form && quick) {
  const sectorNeedsConfirmation = quick.property_type === "home" && quick.property_sector && quick.property_sector !== "residential";
  for (const key of ["property_type", "postcode", "usage_timing", "existing_solar"]) {
    const field = form.elements.namedItem(key);
    if (key === "property_type" && sectorNeedsConfirmation) continue;
    if (field && quick[key]) field.value = quick[key];
  }
  if (sectorNeedsConfirmation) {
    const notice = document.createElement("p");
    notice.className = "form-note";
    notice.setAttribute("role", "status");
    notice.textContent = "Your first-look property type and site category do not match. Choose the correct property type below before calculating so household assumptions are not applied to a different site.";
    form.prepend(notice);
  }
  const bill = form.elements.namedItem("bill_total");
  if (bill && quick.bill) bill.value = quick.bill;
  const days = form.elements.namedItem("bill_days");
  if (days && quick.billing_frequency) days.value = ({ weekly: 7, fortnightly: 14, monthly: 30, quarterly: 91 })[quick.billing_frequency] || "";
  if (quick.existing_solar === "yes") {
    for (const key of ["existing_pv_size_kw", "existing_pv_generation_kwh", "existing_pv_export_kwh"]) {
      const field = form.elements.namedItem(key);
      if (field && quick[key] !== null && quick[key] !== undefined && quick[key] !== "") field.value = quick[key];
    }
  }
}
const batteryIntent = typeof location !== "undefined" && typeof URLSearchParams !== "undefined"
  ? new URLSearchParams(location.search).get("battery_interest")
  : null;
if (form && batteryIntent === "compare") {
  const batteryInterest = form.elements.namedItem("battery_interest");
  if (batteryInterest) batteryInterest.value = "compare";
}
const assessmentIntent = typeof location !== "undefined" && typeof URLSearchParams !== "undefined"
  ? new URLSearchParams(location.search).get("request")
  : null;
if (form && assessmentIntent === "assessment" && typeof next !== "undefined" && next) {
  next.hidden = false;
  const heading = typeof assessmentForm !== "undefined" ? assessmentForm?.querySelector("h3") : null;
  if (heading) {
    heading.setAttribute("tabindex", "-1");
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => heading.focus({ preventScroll: true }));
    } else {
      heading.focus();
    }
  }
}

const siteOperatingProfile = document.querySelector("#site-operating-profile");
const detailedPropertyType = form?.elements.namedItem("property_type");
function updateSiteOperatingProfile() {
  if (!siteOperatingProfile || !detailedPropertyType) return;
  const show = ["business", "farm", "community"].includes(detailedPropertyType.value);
  siteOperatingProfile.hidden = !show;
  if (!show) {
    const hours = siteOperatingProfile.elements.namedItem("site_operating_hours");
    const pattern = siteOperatingProfile.elements.namedItem("site_energy_pattern");
    if (hours) hours.value = "";
    if (pattern) pattern.value = "";
  }
}
detailedPropertyType?.addEventListener("change", updateSiteOperatingProfile);
updateSiteOperatingProfile();

const invalidateEditedInputs = () => {
  if (!lastSnapshot && !lastEstimate) return;
  invalidateComparison();
  results.hidden = true;
  next.hidden = true;
  errorBox.textContent = "Your calculator answers changed. Compare again to update the results, PDF and assessment request.";
  errorBox.hidden = false;
};
form?.addEventListener("input", invalidateEditedInputs);
form?.addEventListener("change", invalidateEditedInputs);

form?.addEventListener("focusin", () => { if (!started) { started = true; track("detailed_calculator_start"); } });
let invalidReported = false;
form?.addEventListener("invalid", () => { if (!invalidReported) { invalidReported = true; track("detailed_calculator_error"); } }, true);
form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  invalidateComparison();
  results.hidden = true;
  next.hidden = true;
  if (!form.reportValidity()) { track("detailed_calculator_error"); return; }
  const data = Object.fromEntries(new FormData(form).entries());
  const monthlyValues = monthlyUsageFields.map((field) => field?.value ?? "");
  const monthlyEntries = monthlyValues.filter((value) => value !== "");
  let monthlyUsageProfile = null;
  let monthlyImportRateProfile = null;
  if (monthlyEntries.length > 0) {
    const parsedMonthlyUsage = monthlyValues.map((value) => value === "" ? NaN : Number(value));
    const annualProfileKwh = parsedMonthlyUsage.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
    const commercialProfile = ["business", "farm", "community"].includes(data.property_type);
    const maximumAnnualProfileKwh = commercialProfile ? 1200000 : 100000;
    if (monthlyEntries.length !== 12 || parsedMonthlyUsage.some((value) => !Number.isFinite(value) || value < 0 || value > 100000)
      || annualProfileKwh < 500 || annualProfileKwh > maximumAnnualProfileKwh) {
      errorBox.textContent = `Enter all 12 monthly kWh values from the bills (500–${maximumAnnualProfileKwh.toLocaleString("en-AU")} kWh total), or leave all months blank.`;
      errorBox.hidden = false;
      track("detailed_calculator_error");
      return;
    }
    if (!["home", "business", "farm", "community"].includes(data.property_type) || !["no", "yes"].includes(data.existing_solar)) {
      errorBox.textContent = "Monthly grid-import profiles are available for homes and business, farm or community sites when solar status is known. Request a personal assessment for other sites.";
      errorBox.hidden = false;
      track("detailed_calculator_error");
      return;
    }
    monthlyUsageProfile = parsedMonthlyUsage;
  }
  const monthlyRateValues = monthlyImportRateFields.map((field) => field?.value ?? "");
  const monthlyRateEntries = monthlyRateValues.filter((value) => value !== "");
  if (monthlyRateEntries.length > 0) {
    const parsedMonthlyRates = monthlyRateValues.map((value) => value === "" ? NaN : Number(value));
    const commercialProfile = ["business", "farm", "community"].includes(data.property_type);
    const monthlyRatesAllowed = commercialProfile || (data.property_type === "home" && data.existing_solar === "no");
    if (!monthlyUsageProfile || !monthlyRatesAllowed || monthlyRateEntries.length !== 12
      || parsedMonthlyRates.some((value) => !Number.isFinite(value) || value < 0 || value > 10)) {
      errorBox.textContent = "Enter all 12 effective import rates only for a home without existing solar or for a commercial bill baseline, with the matching 12 monthly grid-import values; otherwise leave monthly rates blank.";
      errorBox.hidden = false;
      track("detailed_calculator_error");
      return;
    }
    monthlyImportRateProfile = parsedMonthlyRates;
  }
  for (const field of monthlyUsageFields) if (field) delete data[field.name];
  for (const field of monthlyImportRateFields) if (field) delete data[field.name];
  let intervalProfile = null;
  const intervalFile = intervalDataFile?.files?.[0];
  if (intervalFile) {
    const [solarField, batteryField, interestField] = intervalEligibilityFields;
    if (solarField?.value !== "yes" || batteryField?.value !== "no" || interestField?.value !== "compare"
      || !Number.isFinite(Number(data.battery_usable_kwh)) || Number(data.battery_usable_kwh) < 5 || Number(data.battery_usable_kwh) > 50) {
      errorBox.textContent = "Interval data is only used for confirmed existing solar, no installed battery, a comparison request and a stated usable battery capacity."; errorBox.hidden = false; track("detailed_calculator_error"); return;
    }
    try { intervalProfile = await parseIntervalCsv(intervalFile); }
    catch (error) { errorBox.textContent = error instanceof Error ? error.message : "Check the interval CSV."; errorBox.hidden = false; track("detailed_calculator_error"); return; }
  }
    const numeric = ["bill_total", "bill_days", "kwh_period", "daily_supply_charge", "flat_rate", "peak_rate", "offpeak_rate", "controlled_rate", "peak_usage_share_percent", "controlled_usage_share_percent", "demand_charge_aud_per_kw", "peak_demand_kw", "fit_rate", "battery_usable_kwh", "battery_quote_aud", "solar_replacement_cost_aud", "solar_replacement_year", "battery_replacement_cost_aud", "battery_replacement_year", "existing_pv_size_kw", "existing_pv_generation_kwh", "existing_pv_export_kwh"];
  for (const key of numeric) data[key] = data[key] === "" || data[key] === undefined ? null : Number(data[key]);
  if (!data.usage_timing) data.usage_timing = "unsure";
  if (!data.tariff_type) data.tariff_type = "";
  if (!data.demand_period) data.demand_period = null;
  if (!data.battery_interest) data.battery_interest = "unsure";
    if ((data.solar_replacement_cost_aud === null) !== (data.solar_replacement_year === null)
      || (data.battery_replacement_cost_aud === null) !== (data.battery_replacement_year === null)) {
      errorBox.textContent = "For each replacement you want included, enter both the cost and year, or leave both blank.";
      errorBox.hidden = false;
      track("detailed_calculator_error");
      return;
    }
  if (!Number.isFinite(data.bill_total) || data.bill_total <= 0 || !Number.isInteger(data.bill_days) || data.bill_days < 1 || data.bill_days > 366) {
    errorBox.textContent = "Check the bill amount and the number of days.";
    errorBox.hidden = false;
    track("detailed_calculator_error");
    return;
  }
  errorBox.hidden = true;
  // Keep the attempted inputs for a voluntary assessment even if the online model fails.
  // An estimate becomes usable only if the matching response is accepted below.
  lastSnapshot = data;
  const requestVersion = calculationGeneration;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = "Comparing your options…";
  results.hidden = false;
  report.replaceChildren(node("p", "Calculating an indicative comparison from local solar-resource data…"));
  next.hidden = true;
  try {
    const estimatePayload = {
      ...data,
      ...(intervalProfile ? { interval_profile: intervalProfile } : {}),
      ...(monthlyUsageProfile ? { monthly_usage_kwh: monthlyUsageProfile } : {}),
      ...(monthlyImportRateProfile ? { monthly_import_rate_aud_per_kwh: monthlyImportRateProfile } : {}),
    };
    const response = await fetch("/api/detailed-estimate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(estimatePayload) });
    const body = await response.json();
    if (requestVersion !== calculationGeneration) return;
    if (!response.ok) throw new Error(body.error || "We could not calculate this comparison.");
    lastEstimate = body;
    lastReportInput = {
      ...data,
      ...(monthlyUsageProfile ? { monthly_usage_kwh: [...monthlyUsageProfile] } : {}),
      ...(monthlyImportRateProfile ? { monthly_import_rate_aud_per_kwh: [...monthlyImportRateProfile] } : {}),
    };
    try { sessionStorage.setItem(summaryKey, JSON.stringify({ input: data, estimate: body })); } catch {}
    renderEstimate(body, data);
    results.scrollIntoView({ behavior: "smooth", block: "start" });
    next.hidden = false;
    track(body.status === "estimate" ? "detailed_calculator_complete" : "detailed_calculator_error");
  } catch (error) {
    if (requestVersion !== calculationGeneration) return;
    discardEstimateRetainingInputs();
    report.replaceChildren(node("h2", "We could not complete the estimate"));
    report.append(node("p", error instanceof Error ? error.message : "Please try again or ask Mark to review your bill."));
    report.append(node("p", "You can still ask Mark to review your bill using the answers you entered. No solar estimate or PDF has been generated."));
    results.hidden = false;
    next.hidden = false;
    track("detailed_calculator_error");
  } finally {
    button.disabled = false;
    button.textContent = "Compare my bill and solar options";
  }
});

document.querySelector("#download-report")?.addEventListener("click", downloadPdf);
document.querySelector("#download-technical-report")?.addEventListener("click", downloadTechnicalPdf);
document.querySelector("#detailed-sunspot-link")?.addEventListener("click", () => track("sunspot_selected"));
document.querySelector("#detailed-assessment-link")?.addEventListener("click", () => track("assessment_selected"));

const assessmentBillFiles = assessmentForm?.elements.namedItem("assessment_bill_files");
const assessmentStorageConsent = assessmentForm?.elements.namedItem("storage_consent");
const assessmentPdfTextConsent = assessmentForm?.elements.namedItem("pdf_text_extraction_consent");
const assessmentBillFileHelp = document.querySelector("#assessment-bill-file-help");
const readAssessmentBillFiles = () => Array.from(assessmentBillFiles?.files || []);
function updateAssessmentStorageRequirement() {
  if (assessmentStorageConsent) assessmentStorageConsent.required = readAssessmentBillFiles().length > 0;
}
assessmentForm?.addEventListener("reset", () => setTimeout(updateAssessmentStorageRequirement, 0));
assessmentBillFiles?.addEventListener("change", () => {
  const files = readAssessmentBillFiles();
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (assessmentBillFileHelp) assessmentBillFileHelp.textContent = files.length
    ? `${files.length} file${files.length === 1 ? "" : "s"} selected · ${(totalBytes / 1024 / 1024).toFixed(2)} MB total. Maximum five files, 1.8 MB each.`
    : "Each file must be 1.8 MB or smaller. You can also send the bill later using the reference after your request is saved.";
  updateAssessmentStorageRequirement();
});
function assessmentReferenceLink(path, label, reference) {
  const link = document.createElement("a");
  link.href = path;
  link.textContent = label;
  link.addEventListener("click", () => {
    try { sessionStorage.setItem("ewm_private_reference_handoff_v1", reference); } catch {}
  });
  return link;
}

assessmentForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!assessmentForm.reportValidity()) return;
  const result = document.querySelector("#assessment-result");
  const button = assessmentForm.querySelector('button[type="submit"]');
  const fields = Object.fromEntries(new FormData(assessmentForm).entries());
  const billFiles = readAssessmentBillFiles();
  const hasReviewedEstimate = lastEstimate?.status === "estimate";
  if (!lastEstimate) {
    if (!form?.reportValidity()) {
      result.className = "form-result error";
      result.textContent = "Complete the required property and bill details first.";
      form?.querySelector(":invalid")?.focus();
      return;
    }
    const directInputs = Object.fromEntries(new FormData(form).entries());
    const numeric = ["bill_total", "bill_days", "kwh_period", "daily_supply_charge", "flat_rate", "peak_rate", "offpeak_rate", "controlled_rate", "fit_rate", "battery_usable_kwh", "battery_quote_aud", "existing_pv_size_kw", "existing_pv_generation_kwh", "existing_pv_export_kwh", "peak_usage_share_percent", "controlled_usage_share_percent", "demand_charge_aud_per_kw", "peak_demand_kw", "solar_replacement_cost_aud", "solar_replacement_year", "battery_replacement_cost_aud", "battery_replacement_year"];
    for (const key of numeric) directInputs[key] = directInputs[key] === "" || directInputs[key] === undefined ? null : Number(directInputs[key]);
    if (!directInputs.usage_timing) directInputs.usage_timing = "unsure";
    if (!directInputs.tariff_type) directInputs.tariff_type = "";
    if (!directInputs.battery_interest) directInputs.battery_interest = "unsure";
    lastSnapshot = directInputs;
  }
  if (billFiles.length > 5 || billFiles.some(file => file.size > 1_800_000)) {
    result.className = "form-result error";
    result.textContent = "Choose up to five bill files, each 1.8 MB or smaller. You can send larger files later using the reference.";
    return;
  }
  if (billFiles.length && fields.storage_consent !== "yes") {
    result.className = "form-result error";
    result.textContent = "Please agree to bill storage before uploading the selected files. Your assessment request has not been sent.";
    assessmentStorageConsent?.focus();
    return;
  }
  result.className = "form-result";
  result.textContent = "Saving your assessment request…";
  button.disabled = true;
  let requestSaved = false;
  let uploadRecoveryRequired = false;
  let savedReference = "";
  const data = lastSnapshot;
  const assessmentPropertySector = resolveAssessmentPropertySector(data.property_type, quick?.property_sector);
  const lines = [hasReviewedEstimate
    ? "Free personal energy assessment requested after a completed estimate. Entered values and online figures remain unverified until Mark reviews the source bill."
    : lastEstimate?.status === "limited"
      ? "Free personal energy assessment requested after an online review that could not produce a solar comparison. The entered details remain unverified; Mark can review the source bill."
      : "Free personal energy assessment requested directly. These entered bill details have not been modelled or verified; review the source bill before making recommendations.",
    `Property type: ${data.property_type}.`, `Postcode: ${data.postcode}.`, `Bill: ${data.bill_total} over ${data.bill_days} days.`];
  if (["business", "farm", "community"].includes(data.property_type)) {
    for (const [key, label, limit] of [["site_operating_hours", "Site operating days and hours", 180], ["site_energy_pattern", "Site seasonal or major energy loads", 240]]) {
      const value = typeof fields[key] === "string" ? fields[key].trim().slice(0, limit) : "";
      if (value) lines.push(`${label} (customer supplied; not used in the online estimate): ${value}`);
    }
  }
  if (assessmentPropertySector) lines.push(`Property sector: ${assessmentPropertySector}.`);
  if (data.kwh_period) lines.push(`Billed usage: ${data.kwh_period} kWh.`);
  if (lastEstimate?.status === "estimate") lines.push(`Calculator annual bill baseline: $${lastEstimate.annual_bill_aud}; solar option A ${lastEstimate.scenarios[1].size_kw} kW, indicative savings ${lastEstimate.scenarios[1].annual_savings_range_aud.map((v) => `$${v}`).join("–")}/year.`);
  if (data.tariff_type) lines.push(`Tariff type: ${data.tariff_type}.`);
  for (const key of ["daily_supply_charge", "flat_rate", "peak_rate", "offpeak_rate", "controlled_rate", "peak_usage_share_percent", "controlled_usage_share_percent", "demand_charge_aud_per_kw", "demand_period", "peak_demand_kw", "fit_rate", "battery_usable_kwh", "battery_quote_aud", "solar_replacement_cost_aud", "solar_replacement_year", "battery_replacement_cost_aud", "battery_replacement_year"]) if (data[key] !== null && data[key] !== undefined && data[key] !== "") lines.push(`${key.replaceAll("_", " ")}: ${data[key]}`);
  for (const key of ["usage_timing", "existing_solar", "battery_status", "battery_interest", "future_loads"]) if (data[key]) lines.push(`${key.replaceAll("_", " ")}: ${data[key]}`);
  if (data.existing_solar === "yes") {
    const existingPvLabels = {
      existing_pv_size_kw: ["Existing PV capacity", "kW"],
      existing_pv_generation_kwh: ["Reported annual PV generation", "kWh"],
      existing_pv_export_kwh: ["Reported annual solar exports", "kWh"],
    };
    for (const [key, [label, unit]] of Object.entries(existingPvLabels)) {
      if (data[key] !== null && data[key] !== undefined && data[key] !== "") lines.push(`${label}: ${data[key]} ${unit}.`);
    }
  }
  const payload = {
    property_sector: assessmentPropertySector,
    name: fields.name, email: fields.email, phone: fields.phone || "", contact_preference: fields.contact_preference, interest: "Free personal energy assessment",
    postcode: data.postcode, message: lines.join("\n").slice(0, 2000), consent: fields.consent,
    website: fields.website || "",
    ...(hasReviewedEstimate ? { calculator_snapshot: {
      schema: "ewm-detailed-calculator-input/v1",
      // Store only the non-profile summary; 12-month customer profiles are for
      // the on-screen/PDF comparison and must not enter the named CRM record.
      inputs: data,
      estimate: lastEstimate?.status === "estimate" ? lastEstimate : null,
      incentives: lastEstimate?.incentives || null,
    } } : {}),
  };
  try {
    // A lost response may follow a successful server write. Retain the same idempotency
    // key for identical details; never silently submit changed details under that key.
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
    const payloadHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    let pending = pendingAssessmentMemory;
    try { pending = JSON.parse(sessionStorage.getItem(pendingAssessmentKey) || "null") || pendingAssessmentMemory; } catch {}
    if (pending && (typeof pending.id !== "string" || !/^[0-9a-f-]{36}$/i.test(pending.id) || pending.payload_hash !== payloadHash)) {
      result.className = "form-result error";
      result.replaceChildren(document.createTextNode("An earlier assessment request may have been saved, but these details are different. Retry the original details to check its result. To intentionally create a separate request, choose "));
      const startAgain = document.createElement("button");
      startAgain.type = "button";
      startAgain.className = "button secondary";
      startAgain.textContent = "Start a new assessment request";
      startAgain.addEventListener("click", () => { clearPendingAssessment(); assessmentForm.requestSubmit(); }, { once: true });
      result.append(startAgain, document.createTextNode(". No additional assessment was submitted."));
      return;
    }
    payload.submission_id = pending?.id ?? crypto.randomUUID();
    pendingAssessmentMemory = { id: payload.submission_id, payload_hash: payloadHash };
    try { sessionStorage.setItem(pendingAssessmentKey, JSON.stringify(pendingAssessmentMemory)); } catch {}
    const response = await fetch("/api/enquiries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const body = await response.json();
    if (!response.ok) {
      // A validation rejection proves that this request was not saved; the customer
      // can correct fields without an unnecessary duplicate-warning step.
      if (response.status === 400 || response.status === 422) clearPendingAssessment();
      throw new Error(body.error || "We could not save your request.");
    }
    if (body.ok !== true || !/^EWM-[0-9A-F]{10}$/.test(body.reference || "")) throw new Error("Your request could not be confirmed. Please try again.");
    requestSaved = true;
    savedReference = body.reference;
    clearPendingAssessment();
    // A reporting integration must never undo a confirmed customer receipt.
    try {
      if (response.status === 202 && !body.duplicate) reportSafely(() => window.EWMAnalytics?.trackEnquiryCreated?.("assessment", body.reference));
      track("assessment_selected");
    } catch {}
    if (billFiles.length) {
      const uploadForm = new FormData();
      uploadForm.set("reference", body.reference);
      uploadForm.set("email", fields.email);
      for (const file of billFiles) uploadForm.append("files", file, file.name);
      uploadForm.set("storage_consent", "yes");
      if (fields.pdf_text_extraction_consent === "yes") uploadForm.set("pdf_text_extraction_consent", "yes");
      try {
        const uploadResponse = await fetch("/api/bill-documents", { method: "POST", body: uploadForm });
        const uploadBody = await uploadResponse.json();
        if (!uploadResponse.ok) throw new Error(uploadBody.error || "Bill upload could not be saved.");
        result.className = "form-result success";
        const received = Number(uploadBody.received) || 0;
        if (received > 0 && uploadBody.ok === true) reportSafely(() => window.EWMAnalytics?.trackAction?.("bill_upload_complete"));
        const uploadSummary = received > 0
          ? `${received} new bill file${received === 1 ? "" : "s"} saved`
          : "the selected bill files were already saved";
        result.textContent = `Thanks — your assessment request and ${uploadSummary} to ${body.reference}. Mark has not reviewed them yet.`;
        const progressLink = assessmentReferenceLink("/progress/", "Check your enquiry progress.", body.reference);
        result.append(document.createTextNode(" "), progressLink);
        assessmentForm.reset();
        if (assessmentBillFileHelp) assessmentBillFileHelp.textContent = "Each file must be 1.8 MB or smaller. You can also send the bill later using the reference after your request is saved.";
      } catch {
        uploadRecoveryRequired = true;
        result.className = "form-result error";
        result.replaceChildren(
          document.createTextNode(`Your assessment request is saved as ${body.reference}, but the bill files were not stored. Continue the secure upload with this reference: `),
          assessmentReferenceLink("/bill-upload/", "secure bill upload", body.reference),
          document.createTextNode(". The assessment request was not resubmitted.")
        );
        assessmentForm.reset();
        button.textContent = "Assessment request saved";
        button.disabled = true;
        if (assessmentBillFileHelp) assessmentBillFileHelp.textContent = "Each file must be 1.8 MB or smaller. You can also send the bill later using the reference after your request is saved.";
      }
      return;
    }
    result.className = "form-result success";
    result.textContent = `Thanks — your assessment request is saved. Reference ${body.reference}. Mark has not reviewed it yet.`;
    const billLink = assessmentReferenceLink("/bill-upload/", "Upload your power bill securely.", body.reference);
    const progressLink = assessmentReferenceLink("/progress/", "Check your enquiry progress.", body.reference);
    result.append(document.createTextNode(" "), billLink, document.createTextNode(" · "), progressLink);
    assessmentForm.reset();
  } catch (error) {
    result.className = "form-result error";
    result.textContent = requestSaved
      ? `Your assessment request is saved as ${savedReference}.`
      : `${error instanceof Error ? error.message : "We could not confirm your request."} If the result was uncertain, retry with the same details; we will use the same submission ID rather than create a duplicate.`;
  } finally {
    if (!uploadRecoveryRequired) {
      button.disabled = false;
      button.textContent = "Send my assessment request";
    }
  }
});
// The optional calculator never submits a named enquiry. This explicit click retains
// only bill inputs in same-tab session storage for the consented Free Assessment page.
document.querySelectorAll("[data-detailed-handoff]").forEach(link => link.addEventListener("click", () => {
 if (!form) return;
 const fields = ["property_type","postcode","usage_timing","future_loads","bill_total","bill_days","kwh_period","tariff_type","daily_supply_charge","flat_rate","peak_rate","offpeak_rate","controlled_rate","peak_usage_share_percent","controlled_usage_share_percent","demand_charge_aud_per_kw","demand_period","peak_demand_kw","fit_rate","existing_solar","existing_pv_size_kw","existing_pv_generation_kwh","existing_pv_export_kwh","battery_status","battery_interest","battery_usable_kwh","battery_install_date","battery_quote_aud"];
 const values = new FormData(form);
 const input = Object.fromEntries(fields.filter(key => typeof values.get(key) === "string" && values.get(key).trim()).map(key => [key, values.get(key).trim()]));
 try {
  if (input.property_type || input.postcode || input.bill_total) sessionStorage.setItem(summaryKey, JSON.stringify({input,source:"explicit-detailed-journey-v13"}));
  else sessionStorage.removeItem(summaryKey);
  sessionStorage.removeItem("ewm_detailed_check_v1");
 } catch {}
}));
