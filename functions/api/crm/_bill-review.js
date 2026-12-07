const FIELD_RULES = [
  ["retailer", /^(?:electricity\s+)?(?:retailer|provider)\s*[:#-]\s*(.{2,100})$/i],
  ["bill_period", /^(?:billing|bill|service)\s+period\s*[:#-]\s*(.{3,100})$/i],
  ["billed_days", /^(?:number\s+of\s+)?(?:billed|billing)\s+days\s*[:#-]\s*(\d{1,3})\s*(?:days?)?$/i],
  ["total_usage_kwh", /^(?:(?:total|electricity|energy)\s+)?(?:usage|consumption)\s*[:#-]\s*([\d,]+(?:\.\d+)?)\s*kwh\b/i],
  ["supply_charge", /^(?:daily\s+)?(?:supply|service)\s+charge\s*[:#-]\s*(\$?\s*\d[\d,.]*\s*(?:cents?|\$)?\s*(?:per\s+day|\/day|\/d)?)$/i],
  ["controlled_load_rate", /^(?:controlled[ -]?load|off[ -]?peak controlled[ -]?load)\s+(?:usage|energy)\s+(?:rate|charge\s+rate)\s*[:#-]\s*(\$?\s*\d+(?:\.\d+)?\s*(?:cents?|\$)?\s*(?:per\s+kwh|\/kwh))$/i],
  ["peak_usage_rate", /^(?:peak|on[ -]?peak)\s+(?:usage|energy)\s+(?:rate|charge\s+rate)\s*[:#-]\s*(\$?\s*\d+(?:\.\d+)?\s*(?:cents?|\$)?\s*(?:per\s+kwh|\/kwh))$/i],
  ["offpeak_usage_rate", /^off[ -]?peak\s+(?:usage|energy)\s+(?:rate|charge\s+rate)\s*[:#-]\s*(\$?\s*\d+(?:\.\d+)?\s*(?:cents?|\$)?\s*(?:per\s+kwh|\/kwh))$/i],
  ["shoulder_usage_rate", /^shoulder\s+(?:usage|energy)\s+(?:rate|charge\s+rate)\s*[:#-]\s*(\$?\s*\d+(?:\.\d+)?\s*(?:cents?|\$)?\s*(?:per\s+kwh|\/kwh))$/i],
  ["usage_rate", /^(?:(?:general|anytime)\s+)?(?:usage|energy)\s+(?:rate|charge\s+rate)\s*[:#-]\s*(\$?\s*\d+(?:\.\d+)?\s*(?:cents?|\$)?\s*(?:per\s+kwh|\/kwh))$/i],
  ["solar_export_kwh", /^(?:(?:solar|energy)\s+)?(?:export(?:ed)?(?:\s+energy)?|sent to grid)\s*[:#-]\s*([\d,]+(?:\.\d+)?)\s*kwh\b/i],
  ["solar_generation_kwh", /^(?:solar\s+)?(?:generation|generated)\s*[:#-]\s*([\d,]+(?:\.\d+)?)\s*kwh\b/i],
  ["feed_in_tariff", /^(?:solar\s+)?feed[ -]?in\s+(?:tariff|rate|credit)\s*[:#-]\s*(\$?\s*\d+(?:\.\d+)?\s*(?:cents?|\$)?\s*(?:per\s+kwh|\/kwh))$/i],
  ["demand_charge", /^(?:peak\s+)?demand\s+charge\s*[:#-]\s*(.{2,100})$/i],
  ["fees_and_credits", /^(?:other\s+)?(?:fees|credits|concessions|discounts)\s*[:#-]\s*(.{2,100})$/i],
  ["taxes", /^(?:gst|goods and services tax|tax(?:es)?)\s*[:#-]\s*(\$?\s*\d[\d,.]*)$/i],
  ["historical_usage", /^(?:(?:previous|prior|same period last year|average daily)\s+)?(?:period )?(?:usage|consumption)\s+(?:history|last year|previous period|prior period|average daily)\s*[:#-]\s*(.{2,100})$/i],
  ["existing_solar_system", /^(?:existing )?(?:solar|pv) system\s*[:#-]\s*(.{2,160})$/i],
  ["inverter", /^inverter(?: model| type)?\s*[:#-]\s*(.{2,160})$/i],
  ["battery_equipment", /^(?:existing )?battery(?: system| model| type)?\s*[:#-]\s*(.{2,160})$/i],
  ["total_amount_due", /^(?:total\s+)?(?:amount\s+due|bill\s+total|total\s+to\s+pay)\s*[:#-]\s*(\$?\s*\d[\d,.]*)$/i],
];

const FIELD_GUIDANCE = {
  retailer: { materiality: "tariff_context", impact: "Helps identify the retailer and applicable tariff context.", question: "Which retailer issued this bill, if the name is not clear on the copy?" },
  bill_period: { materiality: "core_baseline", impact: "The covered dates are needed to interpret usage and compare the bill period fairly.", question: "Could you confirm the bill's start and end dates if they are not readable?" },
  billed_days: { materiality: "core_baseline", impact: "The number of billed days affects annualising charges and usage.", question: "How many days does this bill cover, if that is not shown clearly?" },
  total_usage_kwh: { materiality: "core_baseline", impact: "Actual billed usage is a key input to a bill-backed comparison.", question: "Could you share the total electricity use in kWh shown on the bill, if it is readable?" },
  supply_charge: { materiality: "core_baseline", impact: "Daily supply charges affect the baseline cost and may remain after a system change.", question: "What daily supply charge is listed, if the bill does not show it clearly?" },
  usage_rate: { materiality: "core_baseline", impact: "An unqualified or general usage rate affects the cost comparison.", question: "Could you confirm the general usage rate if the bill does not show it clearly?" },
  peak_usage_rate: { materiality: "conditional", impact: "Peak-period prices matter only when matched to peak-period usage.", question: "Could you confirm the peak rate and period if they are not clear?" },
  offpeak_usage_rate: { materiality: "conditional", impact: "Off-peak prices must not be applied to all site usage.", question: "Could you confirm the off-peak rate and period if they are not clear?" },
  shoulder_usage_rate: { materiality: "conditional", impact: "Shoulder prices must be matched to shoulder-period usage.", question: "Could you confirm the shoulder rate and period if they are not clear?" },
  controlled_load_rate: { materiality: "conditional", impact: "Controlled-load usage and rates may be billed separately.", question: "Could you confirm the controlled-load rate and usage if they are not clear?" },
  solar_export_kwh: { materiality: "conditional", impact: "Exported energy helps distinguish imports from feed-in credits.", question: "If solar is installed, could you confirm the exported kWh if it is not clear?" },
  solar_generation_kwh: { materiality: "conditional", impact: "Reported generation is useful context but does not prove system performance.", question: "Could you confirm the reported solar generation if available?" },
  feed_in_tariff: { materiality: "conditional", impact: "Relevant where the site already exports solar energy.", question: "If solar is already installed, what feed-in credit rate appears on the bill?" },
  demand_charge: { materiality: "conditional", impact: "May materially affect a business or other demand-tariff comparison.", question: "If this is a demand tariff, could you confirm the demand charge and billing unit?" },
  fees_and_credits: { materiality: "conditional", impact: "Unusual fees, credits or concessions may affect a bill reconciliation.", question: "Are there any unusual fees, credits or concessions that should be included?" },
  taxes: { materiality: "conditional", impact: "GST or another labelled tax may explain part of the bill total.", question: "Could you confirm the labelled GST or tax amount if it is unclear?" },
  historical_usage: { materiality: "conditional", impact: "A labelled prior-period or average-daily usage figure can help show change over time.", question: "Could you confirm the labelled usage history if it is unclear?" },
  existing_solar_system: { materiality: "conditional", impact: "A labelled solar-system reference is context only and does not establish performance or suitability.", question: "Could you confirm the existing solar-system details if they are unclear?" },
  inverter: { materiality: "conditional", impact: "A labelled inverter reference is context only and does not establish condition or compatibility.", question: "Could you confirm the inverter model or capacity if it is unclear?" },
  battery_equipment: { materiality: "conditional", impact: "A labelled battery reference is context only and does not establish capacity, condition or compatibility.", question: "Could you confirm the battery model or capacity if it is unclear?" },
  total_amount_due: { materiality: "cross_check", impact: "Useful for reconciling the extracted components against the bill total.", question: "Could you confirm the total amount due if it is not readable?" },
};

const EXPECTED_FIELDS = FIELD_RULES.map(([name]) => name);
const CORE_FIELDS = EXPECTED_FIELDS.filter(name => FIELD_GUIDANCE[name].materiality === "core_baseline");

function candidateStatus(candidates) {
  const distinct = new Set(candidates.map(item => item.candidate.trim().replace(/\s+/g, " ").toLocaleLowerCase()));
  return distinct.size > 1 ? "conflicting_candidates" : "unverified_candidate";
}

function uniqueCandidate(fields, name) {
  const candidates = fields[name];
  if (!Array.isArray(candidates) || !candidates.length || candidates.some(item => item.status === "conflicting_candidates")) return null;
  const distinct = new Map(candidates.map(item => [item.candidate.trim().replace(/\s+/g, " ").toLocaleLowerCase(), item]));
  return distinct.size === 1 ? [...distinct.values()][0] : null;
}
function strictAmount(candidate) {
  if (!candidate) return null;
  const match = String(candidate.candidate).match(/^\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(.*?)\s*$/);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) && value >= 0 ? { value, unit: match[2].toLowerCase() } : null;
}
function candidateArithmeticCheck(fields) {
  const usage = strictAmount(uniqueCandidate(fields, "total_usage_kwh"));
  const daysCandidate = uniqueCandidate(fields, "billed_days");
  const days = strictAmount(daysCandidate);
  const supply = strictAmount(uniqueCandidate(fields, "supply_charge"));
  const total = strictAmount(uniqueCandidate(fields, "total_amount_due"));
  const rateCandidate = uniqueCandidate(fields, "usage_rate");
  const rate = strictAmount(rateCandidate);
  const rateLabel = rateCandidate?.evidence?.split(":")[0] ?? "";
  const rateIsWholeUsage = rate && !/(?:peak|off[ -]?peak|shoulder|controlled)/i.test(rateLabel)
    && /(?:cents?|¢|\$).*?(?:per\s+kwh|\/kwh)|(?:per\s+kwh|\/kwh)/i.test(rate.unit);
  const supplyIsDaily = supply && /(?:per\s+day|\/day|\/d)/i.test(supply.unit);
  const daysValue = days && /^\s*\d{1,3}\s*$/.test(String(daysCandidate.candidate)) ? days.value : null;
  const usageCharge = usage && rateIsWholeUsage ? usage.value * (/(?:cents?|¢)/i.test(rate.unit) ? rate.value / 100 : rate.value) : null;
  const dailySupply = supply && supplyIsDaily && daysValue !== null
    ? supply.value * (/(?:cents?|¢)/i.test(supply.unit) ? 0.01 : 1) * daysValue
    : null;
  const components = usageCharge !== null && dailySupply !== null ? usageCharge + dailySupply : null;
  const totalAud = total && !total.unit ? total.value : null;
  const comparable = components !== null && totalAud !== null;
  return {
    status: comparable ? "owner_review_candidate" : components !== null ? "component_subtotal_only" : "not_comparable",
    verified: false, arithmetic_checked: false,
    usage_charge_candidate_aud: usageCharge === null ? null : Math.round(usageCharge * 100) / 100,
    supply_charge_candidate_aud: dailySupply === null ? null : Math.round(dailySupply * 100) / 100,
    component_subtotal_candidate_aud: components === null ? null : Math.round(components * 100) / 100,
    reported_total_candidate_aud: totalAud,
    residual_to_total_candidate_aud: comparable ? Math.round((totalAud - components) * 100) / 100 : null,
    note: comparable
      ? "Owner-only arithmetic candidate from one explicitly labelled general usage rate, total kWh, daily supply charge and billed days. The residual may reflect other time-of-use rates, demand charges, solar credits, taxes, fees, concessions or other bill items. Compare every value and the full bill; nothing is verified."
      : "A component subtotal is shown only when the required labels and units are unambiguous. Peak, off-peak, shoulder and controlled-load rates are not applied to all usage. Compare the full bill; nothing is verified.",
  };
}



function strictBillDate(value) {
  const text = String(value ?? "").trim();
  let year, month, day;
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) [, year, month, day] = match.map(Number);
  else {
    match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (match) [, day, month, year] = match.map(Number);
    else {
      match = text.match(/^(\d{1,2})\s+([a-z]{3,9})\s+(\d{4})$/i);
      if (!match) return null;
      day = Number(match[1]);
      year = Number(match[3]);
      const key = match[2].slice(0, 3).toLocaleLowerCase();
      month = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(key) + 1;
    }
  }
  if (![year, month, day].every(Number.isInteger) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? timestamp : null;
}

function billPeriodDayCount(fields) {
  const period = uniqueCandidate(fields, "bill_period");
  const billedDays = uniqueCandidate(fields, "billed_days");
  const parsedDays = strictAmount(billedDays);
  if (!period || !parsedDays || !Number.isInteger(parsedDays.value)) return { status: "not_comparable" };
  const datePattern = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4})\b/gi;
  const tokens = [...String(period.candidate).matchAll(datePattern)].map(match => match[0]);
  if (tokens.length !== 2) return { status: "not_comparable" };
  const start = strictBillDate(tokens[0]);
  const end = strictBillDate(tokens[1]);
  if (start === null || end === null || end < start) return { status: "not_comparable" };
  const elapsedDays = (end - start) / 86400000;
  if (!Number.isInteger(elapsedDays) || elapsedDays < 1) return { status: "not_comparable" };
  const difference = Math.min(Math.abs(parsedDays.value - elapsedDays), Math.abs(parsedDays.value - (elapsedDays + 1)));
  return { status: difference <= 1 ? "consistent_with_date_range" : "mismatch", elapsed_days_candidate: elapsedDays, billed_days_candidate: parsedDays.value };
}

function labelledIdentifiers(source, labelPattern) {
  const values = [];
  for (const match of source.matchAll(labelPattern)) {
    const value = String(match[1] ?? "").trim().toLocaleLowerCase();
    if (value) values.push(value);
  }
  return [...new Set(values)];
}

function billQualityFlags(source, missingFields, conflictingFields, periodDayCount) {
  const flags = [];
  const add = (code, severity, description, ownerAction) =>
    flags.push({ code, severity, description, owner_action: ownerAction });

  add("provider_confidence_unavailable", "review",
    "The text conversion service does not provide a usable OCR confidence score.",
    "Compare every candidate with the original bill before using it.");

  const pageMarkers = [...source.matchAll(/\bpage\s+(\d{1,3})\s*(?:of|\/)\s*(\d{1,3})\b/gi)]
    .map(match => ({ page: Number(match[1]), total: Number(match[2]) }));
  if (!pageMarkers.length) {
    add("page_completeness_unconfirmed", "review",
      "The extracted text does not provide page numbering that can confirm a complete bill.",
      "Check the uploaded PDF page by page, including any continuation or meter pages.");
  } else {
    const totals = new Set(pageMarkers.map(marker => marker.total));
    const pages = new Set(pageMarkers.map(marker => marker.page));
    const expectedTotal = Math.max(...totals);
    const sequenceInvalid = totals.size !== 1 || [...pages].some(page => page < 1 || page > expectedTotal);
    const sequenceIncomplete = sequenceInvalid || Array.from({ length: expectedTotal }, (_, i) => i + 1).some(page => !pages.has(page));
    if (sequenceIncomplete) {
      add("page_sequence_incomplete", "hold",
        "Explicit page markers are inconsistent or show gaps in the bill sequence.",
        "Review all original bill pages and request any missing page before relying on a bill-backed comparison.");
    }
  }

  if (periodDayCount.status === "mismatch") add("bill_period_day_count_mismatch", "hold",
    "The explicitly labeled bill-day count does not reconcile with the parseable billing-period dates.",
    "Compare the bill start/end dates and billed-day count with the original bill before using the annualized values.");

  const nmis = labelledIdentifiers(source, /\bNMI(?:\s*(?:number|no\.?|identifier))?\s*[:#-]\s*([A-Z0-9-]{8,20})/gi);
  if (nmis.length > 1) add("multiple_nmi_identifiers", "hold",
    "More than one distinct labelled NMI appears in the extracted bill text.",
    "Confirm whether the bill covers multiple supply points and keep each NMI associated with the correct site.");

  const meters = labelledIdentifiers(source, /\bmeter(?:\s*(?:number|no\.?|identifier|id))\s*[:#-]\s*([A-Z0-9-]{3,32})/gi);
  if (meters.length > 1) add("multiple_meter_identifiers", "review",
    "More than one distinct labelled meter identifier appears in the extracted bill text.",
    "Check meter-to-site mapping on the source bill before combining usage.");

  if (/\b(?:demand\s+(?:charge|tariff)|maximum\s+demand|kva|kvar|interval\s+(?:meter|data|readings?)|market\s+customer|network\s+tariff)\b/i.test(source)) {
    add("complex_commercial_tariff", "hold",
      "Demand, interval, market-customer or network-tariff terms indicate a bill that needs a specialist tariff review.",
      "Review tariff structure, demand periods and meter data with the original bill; do not apply a flat-rate comparison.");
  }
  if (conflictingFields.length) add("conflicting_labelled_readings", "hold",
    "Different values were found for one or more explicitly labelled bill fields.",
    "Resolve each conflicting reading against the original source before using the affected value.");

  if (CORE_FIELDS.some(name => missingFields.includes(name))) add("core_bill_fields_missing", "review",
    "One or more core bill inputs were not found in explicitly labelled extracted text.",
    "Check the original bill and ask only for information that remains unclear.");

  return {
    flags,
    confidence: {
      status: "not_scored",
      provider_score_available: false,
      conflicting_field_count: conflictingFields.length,
      bill_period_day_count: periodDayCount.status,
      page_completeness: pageMarkers.length
        ? flags.some(flag => flag.code === "page_sequence_incomplete") ? "incomplete_or_inconsistent" : "numbered_sequence_present"
        : "unconfirmed",
      note: "Candidate status is not an OCR confidence score; owner review against the source PDF is required.",
    },
  };
}

function reviewFromFields(fields, source = "") {
  const missingFields = EXPECTED_FIELDS.filter(name => !fields[name]?.length);
  const conflictingFields = EXPECTED_FIELDS.filter(name => fields[name]?.some(item => item.status === "conflicting_candidates"));
  const periodDayCount = billPeriodDayCount(fields);
  const qualityFlags = billQualityFlags(source, missingFields, conflictingFields, periodDayCount);
  const materialGaps = [...CORE_FIELDS, "retailer", "total_amount_due"].filter(name =>
    missingFields.includes(name) || conflictingFields.includes(name),
  ).map(name => {
    const conflicted = conflictingFields.includes(name);
    return {
      field: name,
      materiality: FIELD_GUIDANCE[name].materiality,
      why_it_matters: FIELD_GUIDANCE[name].impact,
      owner_action: conflicted
        ? "Compare each candidate with the original bill; ask the customer only if the source remains unclear."
        : "Check the original bill first. If still unclear, the owner may use this question as a draft for the customer's preferred contact route.",
      customer_question_draft: conflicted ? null : FIELD_GUIDANCE[name].question,
      status: conflicted ? "conflicting_candidates" : "missing_from_extracted_text",
    };
  });
  return {
    status: "owner_review_required",
    verified: false,
    arithmetic_checked: false,
    candidate_arithmetic_check: candidateArithmeticCheck(fields),
    fields,
    missing_fields: missingFields,
    conflicting_fields: conflictingFields,
    critical_missing_fields: CORE_FIELDS.filter(name => missingFields.includes(name)),
    material_gaps: materialGaps,
    candidate_count: EXPECTED_FIELDS.reduce((sum, name) => sum + (fields[name]?.length ?? 0), 0),
    quality_flags: qualityFlags.flags,
    confidence_assessment: qualityFlags.confidence,
    estimate_guidance: {
      qualified_ranges_may_be_possible: true,
      owner_check_required: true,
      note: "Use only after comparing candidates with the source bill. Keep assumptions and uncertainty visible; hold claims affected by conflicting or unverified facts. Missing optional or conditional evidence, including site photos, is not by itself a reason to block a free assessment.",
    },
    warning: "These are unverified text matches. Compare every candidate with the original bill; do not use them as confirmed tariffs, usage, eligibility, or engineering evidence.",
  };
}

/**
 * Extracts explicitly labelled text into temporary owner-review candidates and reports
 * visible completeness/complexity flags. It does not verify a bill or any extracted value.
 */
export function parseBillReviewCandidates(text) {
  const source = typeof text === "string" ? text : "";
  const fields = Object.fromEntries(EXPECTED_FIELDS.map(name => [name, []]));
  for (const line of source.split(/\r?\n/).slice(0, 12000)) {
    const evidence = line.trim();
    if (!evidence || evidence.length > 240) continue;
    for (const [name, pattern] of FIELD_RULES) {
      const match = evidence.match(pattern);
      if (!match) continue;
      const candidate = match[1].trim();
      if (fields[name].length < 20) fields[name].push({ candidate, evidence, status: "unverified_candidate" });
      break;
    }
  }
  for (const name of EXPECTED_FIELDS) {
    if (!fields[name].length) continue;
    const status = candidateStatus(fields[name]);
    fields[name] = fields[name].map(item => ({ ...item, status }));
  }
  return reviewFromFields(fields, source);
}


