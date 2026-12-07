const decisionAnswerKeys = [
  "current_electricity_position",
  "annual_savings",
  "suitable_system_size",
  "indicative_installed_cost",
  "possible_government_support",
  "no_change_comparison",
  "ten_year_outcome",
  "payback",
  "recommendation",
  "uncertainty",
];
const requiredReportSections = ["current_position", "decision_answers", "scenario_comparison", "incentives", "uncertainty", "proposal_evidence"];
const safeMethods = new Set(["photo_from_ground", "bill_or_document", "owner_assisted", "installer_only", "reply_with_existing_document", "none"]);
const boundedText = (value, max = 1200) => typeof value === "string" && value.trim().length >= 8 && value.trim().length <= max;
const unfinished = value => typeof value === "string" ? value.includes("[REPLACE:") :
  Array.isArray(value) ? value.some(unfinished) :
  value && typeof value === "object" ? Object.values(value).some(unfinished) : false;
const unsafePhotoOrElectricalInstruction = /(?:climb|scale)\s+(?:a|the|any)?\s*roof|(?:remove|open)\s+(?:the|an|any)?\s*(?:electrical|meter|switchboard)\s*(?:cover|panel)|(?:expose|touch)\s+(?:live|electrical)\s*(?:wires|cables|terminals)/i;


export function validateReturnedAssessmentManifest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, reason: "manifest_invalid" };
  const manifest = value;
  if (unfinished(manifest)) return { ok: false, reason: "uncompleted_assessment_template" };
  const answers = manifest.decision_answers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)
    || decisionAnswerKeys.some(key => !boundedText(answers[key]))) return { ok: false, reason: "decision_answers_incomplete" };
  const sections = Array.isArray(manifest.report_sections) ? manifest.report_sections : [];
  if (requiredReportSections.some(section => !sections.includes(section))) return { ok: false, reason: "report_sections_incomplete" };
  const scenarios = Array.isArray(manifest.scenario_comparison) ? manifest.scenario_comparison : [];
  const hasNoChange = scenarios.some(item => item && typeof item === "object" && item.kind === "no_change" && boundedText(item.outcome_summary));
  const hasSolarOrLimited = scenarios.some(item => item && typeof item === "object" && ["solar", "limited"].includes(item.kind) && boundedText(item.label, 100) && boundedText(item.outcome_summary));
  if (scenarios.length < 2 || scenarios.length > 6 || !hasNoChange || !hasSolarOrLimited) return { ok: false, reason: "scenario_comparison_incomplete" };
  const readiness = manifest.proposal_readiness;
  if (!readiness || typeof readiness !== "object" || Array.isArray(readiness)) return { ok: false, reason: "proposal_readiness_missing" };
  const received = readiness.received_evidence;
  const requested = readiness.requested_evidence;
  const installerChecks = readiness.installer_only_checks;
  if (!Array.isArray(received) || received.length > 30
    || !Array.isArray(requested) || requested.length > 4
    || !Array.isArray(installerChecks) || installerChecks.length > 10
    || !boundedText(readiness.customer_note)) return { ok: false, reason: "proposal_readiness_incomplete" };
  for (const item of requested) {
    if (!item || typeof item !== "object"
      || !boundedText(item.key, 100)
      || !boundedText(item.title, 180)
      || !boundedText(item.why_needed, 500)
      || !safeMethods.has(item.safe_method)
      || unsafePhotoOrElectricalInstruction.test(item.title)
      || unsafePhotoOrElectricalInstruction.test(item.why_needed)) return { ok: false, reason: "proposal_evidence_request_invalid" };
  }
  if (installerChecks.some(item => !boundedText(item, 500))) return { ok: false, reason: "installer_checks_invalid" };
  if (unsafePhotoOrElectricalInstruction.test(readiness.customer_note)) return { ok: false, reason: "unsafe_customer_instructions" };
  return { ok: true };
}
