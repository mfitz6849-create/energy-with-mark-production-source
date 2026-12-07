import { buildInternalProposalPreparationNote } from "./proposals/proposal-preparation.mjs";
const FAKE_ENQUIRY = "027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224";
const BASE = Object.freeze({
  enquiry_id: FAKE_ENQUIRY,
  property_count: 1,
  current_assessment: null,
  direction: null,
  bill_document_ids: [],
  evidence: [],
  evidence_keys: {
    bill_pages: "Complete electricity bill pages",
    switchboard_meter_photos: "Safe front-view meter or switchboard evidence",
    ground_level_roof_photos: "Ground-level roof photos",
    existing_inverter_details: "Existing inverter details",
    battery_location_view: "Possible battery location evidence",
    operating_pv_profile_future_loads: "Operating profile and future loads",
    multi_site_meter_mapping: "Multi-site and NMI mapping",
    installer_site_review: "Installer site review or technical confirmation",
  },
  readiness: {status: "needs_photos_or_evidence", reasons: ["current_assessment_not_sent_confirmed"]},
});
function fictionalState(scenario) {
  if (scenario === "unverified") return {
    ...BASE,
    evidence: [
      {evidence_key: "bill_pages", status: "received_unverified"},
      {evidence_key: "installer_site_review", status: "installer_only"},
    ],
    readiness: {
      status: "needs_photos_or_evidence",
      reasons: ["current_assessment_not_sent_confirmed", "evidence_unverified_or_needed:bill_pages"],
    },
  };
  if (scenario !== "missing") throw new Error("This scenario is not a permitted fictional test.");
  return {...BASE};
}
const select = document.querySelector("#scenario");
const output = document.querySelector("#output");
const generate = document.querySelector("#generate");
const copy = document.querySelector("#copy");
const status = document.querySelector("#test-status");
generate.addEventListener("click", () => {
  output.value = "";
  copy.disabled = true;
  try {
    const note = buildInternalProposalPreparationNote(fictionalState(select.value));
    if (note.ready_for_formal_proposal || note.source !== "owner_authenticated_readonly_crm" ||
        !note.text.includes("NOT A PROPOSAL") || !note.text.includes("NOT sent-confirmed")) {
      throw new Error("The fictional negative-readiness conditions did not pass.");
    }
    output.value = note.text;
    copy.disabled = false;
    status.textContent = "Fictional note generated successfully. Formal proposal remains blocked. No customer information was accessed or sent.";
  } catch {
    status.textContent = "The fictional demonstration failed its safety checks; no note was released.";
  }
});
select.addEventListener("change", () => {
  output.value = "";
  copy.disabled = true;
  status.textContent = "Scenario changed. Generate again to review its evidence requirements.";
});
copy.addEventListener("click", async () => {
  if (!output.value) return;
  try {
    await navigator.clipboard.writeText(output.value);
    status.textContent = "Fictional internal note copied. Nothing was sent to a customer or provider.";
  } catch {
    status.textContent = "Clipboard access unavailable. Select and copy the note from the box.";
  }
});
