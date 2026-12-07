// Turns an authenticated, readiness-gated CRM case pack into an internal
// OpenSolar input worksheet. No network, provider actions or customer delivery.
const oneLine = (value, max = 200) => {
  if (typeof value !== "string") return "Not recorded";
  const safe = value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  return safe ? safe.slice(0, max) : "Not recorded";
};
const field = value => oneLine(value && typeof value === "object" && "value" in value ? value.value : value);
const list = value => Array.isArray(value) ? value : [];
const fmt = (value, name) => `${name}: ${oneLine(value)}`;

export function buildManualOpenSolarWorksheet(packet) {
  const fingerprint = packet?.snapshot_fingerprint;
  if (packet?.schema !== "energy-with-mark.opensolar-case-pack"
    || typeof fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(fingerprint)
    || packet.work_handoff?.snapshot_fingerprint !== fingerprint
    || packet.work_handoff?.work_task_created !== false
    || packet.workflow_controls?.preparation_only !== true
    || packet.workflow_controls?.customer_contact_sent !== false) {
    throw new Error("An unchanged authorised internal OpenSolar case pack is required.");
  }
  const properties = list(packet.properties);
  const evidence = list(packet.proposal_evidence);
  const bills = list(packet.bill_documents);
  const unknowns = list(packet.design_inputs_not_yet_verified_in_this_structured_pack);
  const assessment = packet.approved_assessment;
  const direction = packet.proposal_direction;
  const lines = [
    "ENERGY WITH MARK — INTERNAL OPENSOLAR INPUT WORKSHEET",
    "NOT A PROPOSAL · NOT A TECHNICAL DESIGN · NOT FOR CUSTOMER DELIVERY",
    "Use only in an authorised owner session; no provider action has occurred.",
    "",
    fmt(packet.case?.reference, "CRM case reference"),
    fmt(packet.case?.enquiry_id, "CRM enquiry ID"),
    fmt(packet.generated_at, "CRM snapshot generated"),
    fmt(fingerprint, "Snapshot fingerprint"),
    "",
    "CUSTOMER — REFERENCE ONLY; DO NOT CONTACT FROM THIS WORKSHEET",
    fmt(field(packet.customer?.name), "Customer name as recorded"),
    fmt(field(packet.customer?.email), "Customer email as recorded"),
    fmt(field(packet.customer?.phone), "Customer phone as recorded"),
    fmt(packet.customer?.identity_review_required?.value === true ? "Yes" : "Not flagged here; still check identity and site authority", "Identity review"),
    fmt(packet.customer?.do_not_contact?.value === true ? "YES — no contact" : "Check current CRM permissions before any contact", "Contact suppression"),
    "",
    "PROPERTIES — verify before entering site/design values",
  ];
  if (!properties.length) lines.push("No linked property details supplied. STOP and obtain site details.");
  for (const [index, p] of properties.entries()) {
    lines.push(`${index + 1}. ${oneLine(p.type, 80)} — ${[p.address,p.suburb,p.state,p.postcode].map(x=>oneLine(x,120)).filter(x=>x!=="Not recorded").join(", ") || "Address not recorded"}`);
    lines.push(`   Property name: ${oneLine(p.name, 200)}; provenance: ${oneLine(p.provenance, 140)}; confidence: ${oneLine(p.confidence, 80)}`);
  }
  lines.push("", "ASSESSMENT AND CUSTOMER DIRECTION");
  if (assessment?.status === "confirmed_sent" && typeof assessment.report_sha256 === "string") {
    lines.push("Assessment sent-confirmed in CRM; report contents NOT included here.");
    lines.push(fmt(assessment.request_id, "Assessment request ID"));
    lines.push(fmt(assessment.sent_at, "Assessment sent timestamp"));
  } else {
    lines.push("NO current sent-confirmed assessment in this pack. Do not infer approval.");
  }
  if (direction) {
    lines.push(fmt(direction.direction, "Owner-recorded customer direction"));
    lines.push(fmt(direction.channel, "Evidence channel"));
    lines.push(fmt(direction.source_reference, "Direction source reference"));
    lines.push(fmt(oneLine(direction.customer_words, 600), "Customer words (owner-recorded; verify scope)"));
  } else {
    lines.push("Customer proposal direction NOT recorded; do not infer consent.");
  }
  lines.push("", `BILL DOCUMENTS: ${bills.length} linked metadata record(s). No bill contents or meter readings are included.`);
  for (const item of bills.slice(0, 20)) {
    lines.push(`- ${oneLine(item.filename, 100)} · ${oneLine(item.document_id, 60)} · retrieve/review securely in the owner CRM`);
  }
  if (bills.length > 20) lines.push(`- ${bills.length - 20} additional document(s) not listed in this worksheet`);
  lines.push("", "EVIDENCE CHECKLIST — owner-recorded, NOT independent technical certification");
  if (!evidence.length) lines.push("No recorded proposal evidence statuses.");
  for (const e of evidence.slice(0, 40)) {
    lines.push(`- ${oneLine(e.title || e.evidence_key, 150)}: ${oneLine(e.status, 50)}; source: ${oneLine(e.source_reference, 140)}`);
  }
  if (evidence.length > 40) lines.push(`- ${evidence.length - 40} additional evidence item(s) in the case pack`);
  lines.push("", "UNVERIFIED TECHNICAL INPUTS — qualified specialist or source review required");
  for (const entry of unknowns.slice(0, 30)) lines.push(`- ${oneLine(entry.item, 240)} — NOT VERIFIED IN THIS PACK`);
  // Field mapping is explicit: customer-reported CRM data is shown as
  // unverified, and technical/price inputs are never inferred from metadata.
  const sourceField = (label, value, source, confidence) => {
    const clean = oneLine(value, 240);
    return clean === "Not recorded"
      ? `- ${label}: UNKNOWN — no supported value in this case pack`
      : `- ${label}: ${clean} [${oneLine(source, 110)}; ${oneLine(confidence, 80)} — verify before OpenSolar entry]`;
  };
  const pendingField = (label, source) => `- ${label}: UNKNOWN — ${source}`;
  lines.push("", "OPENSOLAR ENTRY FIELD MAPPING — source-based, NOT a saved OpenSolar draft");
  lines.push("Contact fields (customer-reported, not identity-verified):");
  lines.push(sourceField("Contact name", packet.customer?.name?.value, packet.customer?.name?.provenance, packet.customer?.name?.confidence));
  lines.push(sourceField("Contact email", packet.customer?.email?.value, packet.customer?.email?.provenance, packet.customer?.email?.confidence));
  lines.push(sourceField("Contact phone", packet.customer?.phone?.value, packet.customer?.phone?.provenance, packet.customer?.phone?.confidence));
  for (const [index, p] of properties.entries()) {
    const site = `Site ${index + 1}`;
    lines.push(`Property ${index + 1}: keep each site's meters, usage and quote separate until mapping verified`);
    for (const [name, value] of [
      ["Property type", p.type],
      ["Site name", p.name],
      ["Street address", p.address],
      ["Suburb / locality", p.suburb],
      ["State / territory", p.state],
      ["Postcode", p.postcode],
    ]) lines.push(sourceField(`${site} — ${name}`, value, p.provenance, p.confidence));
  }
  if (!properties.length) lines.push("Property site input: UNKNOWN — no property is linked in this pack.");
  lines.push("Electricity and consumption inputs (no values are read from bill attachments in this pack):");
  for (const [label, source] of [
    ["NMI and meter-to-property mapping", "inspect each original bill and confirm property"],
    ["Retailer and tariff plan", "inspect current complete bill"],
    ["Supply phase and supply capacity", "meter/switchboard evidence and qualified installer confirmation"],
    ["Annual and seasonal kWh consumption", "verify bill periods or interval data"],
    ["Daytime, evening, overnight and weekend usage profile", "actual interval data or customer-confirmed operation"],
    ["Peak/off-peak/shoulder periods and rates", "current retailer tariff schedule"],
    ["Controlled load and electric hot water", "bill and meter/load verification"],
    ["Demand or capacity charges", "check business tariff and bill"],
    ["Existing solar generation, export and inverter details", "existing system photos, records and installer"],
    ["Feed-in tariff, export assumptions and Free Power Hours eligibility", "current tariff/offer and applicable verified eligibility"],
  ]) lines.push(pendingField(label, source));
  lines.push("System and electrical design inputs (requires qualified verification):");
  for (const [label, source] of [
    ["Roof type, structure, orientation, tilt and usable area", "site evidence and qualified specialist"],
    ["Shading and solar yield", "site model and verified evidence"],
    ["Panel technology, model, quantity and total kW", "current authorised Class A product/design approval"],
    ["Inverter model, phases, AC size and compatibility", "qualified designer and network requirements"],
    ["Battery model, usable kWh, power, placement and backup circuits", "customer objectives and qualified design"],
    ["EV charger and future load allowances", "customer plans and electrical capacity"],
    ["Network export limit and connection approval", "DNSP and installer verification"],
    ["Existing switchboard, protection and installation constraints", "licensed installer"],
    ["Compliance, warranty, installation timeline and logistics", "Class A confirmation"],
  ]) lines.push(pendingField(label, source));
  lines.push("Commercial inputs (never quote or promise values from this worksheet):");
  for (const [label, source] of [
    ["System installed price and scope", "current Class A formal quotation"],
    ["STCs, state schemes, battery incentives and rebate eligibility", "date-specific scheme verification"],
    ["Customer savings, payback and financial projection", "validated tariff, design, load and cost assumptions"],
    ["Finance availability, provider approval and repayment terms", "approved lender and customer suitability"],
    ["Proposal validity and Class A branding", "review actual OpenSolar proposal and installer approval"],
  ]) lines.push(pendingField(label, source));
  lines.push("STOP: Unknown fields must stay blank or explicitly unresolved in OpenSolar, never populated using an assumed value.");
  lines.push("", "SAFE NEXT ACTIONS",
    "1. Recheck live CRM readiness and source references; stop if status or assessment version has changed.",
    "2. Look for an existing OpenSolar project before creating a new draft. Do not duplicate records.",
    "3. Enter only source-confirmed customer/site facts; inspect actual bill, tariff, usage and photos separately.",
    "4. Leave equipment sizing, roof/network design, compliance, rebates, finance, yield and pricing unresolved until supported by qualified review.",
    "5. Save a DRAFT only when authorised. Record actual project ID, timestamp, version, source checks and unresolved items.",
    "6. Mark must review a real Class A-branded OpenSolar output before any separately authorised customer delivery.",
    "Nothing in this worksheet is a quote, an installer design approval, customer consent, an OpenSolar save, a Lark send or a verified rebate.");
  return { text: lines.join("\n"), property_count: properties.length, bill_metadata_count: bills.length, snapshot_fingerprint: fingerprint };
}
