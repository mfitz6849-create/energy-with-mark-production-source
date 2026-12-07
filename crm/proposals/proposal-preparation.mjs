// Read-only internal preparation note. Input is an owner-authenticated readiness GET.
// No bill, design, price, rebate or customer approval can be inferred from missing fields.
const safe = (v, fallback = "not recorded") =>
  typeof v === "string" && v.trim()
    ? v.replace(/[\r\n\t]+/g, " ").replace(/[^\S ]+/g, " ").trim().slice(0, 180)
    : fallback;
const STATUS = Object.freeze({
  verified: "Owner marked verified (recheck original source before design)",
  received_unverified: "Received — owner verification still needed",
  still_needed: "Not yet supplied",
  installer_only: "Installer / qualified specialist must check",
  not_required: "Owner marked not required for this specific scope",
});
export function buildInternalProposalPreparationNote(state) {
  if (!state || typeof state !== "object" || typeof state.enquiry_id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(state.enquiry_id)) {
    throw new Error("Select a current authenticated enquiry before preparing a note.");
  }
  const readiness = state.readiness && typeof state.readiness === "object" ? state.readiness : {};
  const current = state.current_assessment &&
    typeof state.current_assessment.report_sha256 === "string" &&
    typeof state.current_assessment.sent_at === "string";
  const status = safe(readiness.status, "not checked");
  const reasons = Array.isArray(readiness.reasons) ? readiness.reasons : [];
  const evidence = Array.isArray(state.evidence) ? state.evidence : [];
  const keys = state.evidence_keys && typeof state.evidence_keys === "object" ? state.evidence_keys : {};
  const byKey = new Map(evidence.filter(x => x && typeof x.evidence_key === "string").map(x => [x.evidence_key, x]));
  const billCount = Array.isArray(state.bill_document_ids) ? state.bill_document_ids.length : 0;
  const direction = state.direction && typeof state.direction === "object"
    ? safe(state.direction.direction, "not recorded") : "not recorded";
  const lines = [
    "ENERGY WITH MARK — INTERNAL PROPOSAL PREPARATION NOTE",
    "NOT A PROPOSAL · NOT AN OPENSOLAR DESIGN · NOT FOR CUSTOMER DELIVERY",
    "This note is generated from currently recorded CRM fields only. It does not verify source documents.",
    "",
    "Enquiry ID: " + state.enquiry_id,
    "Proposal readiness: " + status,
    "Recorded reason(s): " + (reasons.length ? reasons.slice(0, 20).map(v => safe(v)).join("; ") : "none supplied by readiness API"),
    "Assessment delivery: " + (current ? "Sent-confirmed record present; confirm it is current" : "NOT sent-confirmed — formal proposal blocked"),
    "Customer proposal direction: " + direction + (direction === "not recorded" ? " — obtain and document the customer's actual wishes" : " — review the recorded source"),
    "Linked property records: " + (Number.isInteger(state.property_count) ? state.property_count : "unverified"),
    "Customer bill files recorded: " + billCount + (billCount ? " — review full pages, tariff and currency" : " — full electricity bill still needed"),
    "",
    "EVIDENCE CHECKLIST — internal status, not a verified design specification:",
  ];
  for (const [key, title] of Object.entries(keys).slice(0, 35)) {
    const record = byKey.get(key);
    const label = record ? STATUS[record.status] || "Status requires review" : "Not reviewed";
    lines.push("- " + safe(title, key) + ": " + label);
  }
  lines.push(
    "",
    "OWNER NEXT ACTIONS (not automated):",
    "1. Confirm the customer still wants an assessment or discussion; do not infer authority to send a proposal.",
    "2. Obtain all electricity bill pages and verify tariff, energy use, export and seasonal/interval assumptions.",
    "3. Check safe ground-level site evidence. Do not request roof access or removal of electrical covers.",
    "4. Confirm supply phase, roof/site conditions, export constraints, existing equipment and proposed loads through qualified review.",
    "5. Verify current Class A equipment, compatible design, availability, network rules, incentives, finance and installed pricing from authorised sources.",
    "6. Establish genuine sent-confirmed assessment and recorded customer proposal direction before marking any formal OpenSolar version ready.",
    "",
    "STOP: No OpenSolar project creation/change, price commitment, customer message, send confirmation or installer handover is authorised by this note."
  );
  return { text: lines.join("\n"), ready_for_formal_proposal: Boolean(current && status === "ready_for_proposal"), source: "owner_authenticated_readonly_crm" };
}
