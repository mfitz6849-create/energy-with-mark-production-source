import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateProposalReadiness,
  extractAgreedCustomerReminder,
  localDateTimeToUtc,
  parseProposalDirection,
  proposalReadinessHostAllowed,
  proposalReadinessEvidenceKeys,
  proposalCustomerContactPermitted,
  openSolarCasePackPermission,
} from "../functions/api/crm/proposal-readiness-policy.mjs";

const assessment = { request_id: "req-1", report_sha256: "a".repeat(64), sent_at: "2026-10-24T10:00:00Z" };
const evidence = Object.entries(proposalReadinessEvidenceKeys).map(([evidence_key]) => ({
  evidence_key,
  status: evidence_key === "bill_pages" ? "verified" : "not_required",
  source_reference: evidence_key === "bill_pages" ? "bill-1" : null,
  owner_note: "Not applicable to this confirmed scope.",
}));
const directionRecord = {
  direction: "formal_proposal",
  assessment_request_id: assessment.request_id,
  assessment_report_sha256: assessment.report_sha256,
  channel: "call",
  source_reference: "2026-10-24 10:00 Melbourne",
};
const readyInput = {
  propertyCount: 1,
  currentAssessment: assessment,
  directionRecord,
  evidence,
  billDocumentIds: ["bill-1"],
};

test("allows the business host and Cloudflare Pages preview hosts without suffix confusion", () => {
  assert.equal(proposalReadinessHostAllowed("energywithmark.com.au"), true);
  assert.equal(proposalReadinessHostAllowed("energy-with-mark-business.pages.dev"), true);
  assert.equal(proposalReadinessHostAllowed("feat-proposal-readiness-gate.energy-with-mark-business.pages.dev"), true);
  assert.equal(proposalReadinessHostAllowed("70f2f877.energy-with-mark-business.pages.dev"), true);
  assert.equal(proposalReadinessHostAllowed("energy-with-mark-business.pages.dev.attacker.example"), false);
  assert.equal(proposalReadinessHostAllowed("attacker-energy-with-mark-business.pages.dev"), false);
});

test("extracts only a valid latest customer-agreed trigger for the Today planner", () => {
  const event = { workflow: "proposal_readiness_direction/v1", reminder_agreed: true, reminder_trigger: "After the next harvest", direction: "wait", recorded_at: "2026-10-24T12:00:00.000Z" };
  assert.deepEqual(extractAgreedCustomerReminder(JSON.stringify(event)), { direction: "wait", trigger: "After the next harvest", recorded_at: event.recorded_at, due_at: null, time_zone: null });
  assert.deepEqual(extractAgreedCustomerReminder(JSON.stringify({ ...event, reminder_due_at: "2026-01-14T23:30:00.000Z", reminder_time_zone: "Australia/Sydney" })), { direction: "wait", trigger: "After the next harvest", recorded_at: event.recorded_at, due_at: "2026-01-14T23:30:00.000Z", time_zone: "Australia/Sydney" });
  assert.equal(extractAgreedCustomerReminder(JSON.stringify({ ...event, reminder_agreed: false })), null);
  assert.equal(extractAgreedCustomerReminder(JSON.stringify({ ...event, workflow: "other" })), null);
  assert.equal(extractAgreedCustomerReminder(JSON.stringify({ ...event, reminder_trigger: "no" })), null);
  assert.equal(extractAgreedCustomerReminder("invalid-json"), null);
});

test("requires a documented direction with bounded source, actual words, and internal scope note", () => {
  const base = { direction: "formal_proposal", channel: "call", source_reference: "2026-10-24 10:00", customer_words: "Please prepare the proposal.", owner_note: "Scope is indicative pending installer review.", reminder_agreed: false, reminder_trigger: "" };
  assert.equal(parseProposalDirection(base).ok, true);
  assert.equal(parseProposalDirection({ ...base, channel: "chat" }).ok, false);
  assert.equal(parseProposalDirection({ ...base, direction: "unknown" }).ok, false);
  assert.equal(parseProposalDirection({ ...base, customer_words: "yes" }).ok, false);
  assert.equal(parseProposalDirection({ ...base, reminder_agreed: true, reminder_trigger: "After the next harvest" }).ok, true);
  assert.equal(parseProposalDirection({ ...base, reminder_agreed: true, reminder_trigger: "" }).ok, false);
  assert.equal(parseProposalDirection({ ...base, reminder_agreed: false, reminder_trigger: "After the next harvest" }).ok, false);
  assert.equal(parseProposalDirection({ ...base, reminder_agreed: "yes", reminder_trigger: "After the next harvest" }).ok, false);
  const dated = parseProposalDirection({ ...base, reminder_agreed: true, reminder_trigger: "Call in January", reminder_local_at: "2027-01-15T10:30", reminder_time_zone: "Australia/Sydney" });
  assert.equal(dated.ok, true);
  assert.equal(dated.value.reminder_due_at, "2027-01-14T23:30:00.000Z");
  assert.equal(dated.value.reminder_time_zone, "Australia/Sydney");
  assert.equal(parseProposalDirection({ ...base, reminder_agreed: false, reminder_local_at: "2027-01-15T10:30", reminder_time_zone: "Australia/Sydney" }).ok, false);
  assert.equal(parseProposalDirection({ ...base, reminder_agreed: true, reminder_trigger: "Call in January", reminder_local_at: "2027-01-15T10:30", reminder_time_zone: "Pacific/Auckland" }).ok, false);
});

test("converts Australian local reminder times and rejects daylight-saving gaps and repeats", () => {
  assert.equal(localDateTimeToUtc("2027-01-15T10:30", "Australia/Sydney"), "2027-01-14T23:30:00.000Z");
  assert.equal(localDateTimeToUtc("2027-01-15T10:30", "Australia/Adelaide"), "2027-01-15T00:00:00.000Z");
  assert.equal(localDateTimeToUtc("2026-10-04T02:30", "Australia/Sydney"), null);
  assert.equal(localDateTimeToUtc("2026-04-05T02:30", "Australia/Sydney"), null);
  assert.equal(localDateTimeToUtc("2027-02-31T10:30", "Australia/Sydney"), null);
});

test("blocks without latest Sent-confirmed assessment or a linked property", () => {
  assert.deepEqual(evaluateProposalReadiness({ ...readyInput, currentAssessment: null }).reasons, ["current_assessment_not_sent_confirmed"]);
  assert.equal(evaluateProposalReadiness({ ...readyInput, propertyCount: 0 }).reasons[0], "property_not_linked_to_opportunity");
});

test("requires direction to match the exact current assessment and linked customer email", () => {
  assert.equal(evaluateProposalReadiness({ ...readyInput, directionRecord: null }).status, "needs_customer_direction");
  assert.deepEqual(evaluateProposalReadiness({ ...readyInput, directionRecord: { ...directionRecord, assessment_request_id: "older" } }).reasons, ["assessment_changed_after_direction_recorded"]);
  assert.deepEqual(evaluateProposalReadiness({ ...readyInput, directionRecord: { ...directionRecord, channel: "email" }, emailSourceLinked: false }).reasons, ["email_source_not_linked_to_customer"]);
});

test("requires a verified bill document whose exact ID is linked", () => {
  const withoutBill = evidence.map(item => item.evidence_key === "bill_pages" ? { ...item, status: "received_unverified" } : item);
  assert.deepEqual(evaluateProposalReadiness({ ...readyInput, evidence: withoutBill }).reasons, ["verified_bill_source_missing"]);
  assert.deepEqual(evaluateProposalReadiness({ ...readyInput, billDocumentIds: ["different-id"] }).reasons, ["verified_bill_source_missing"]);
});

test("requires an explicit status for each technical evidence category", () => {
  const missing = evidence.filter(item => item.evidence_key !== "battery_location_view");
  assert.deepEqual(evaluateProposalReadiness({ ...readyInput, evidence: missing }).reasons, ["evidence_status_missing:battery_location_view"]);
});

test("allows owner-documented not-required evidence and permits proposal readiness", () => {
  assert.deepEqual(evaluateProposalReadiness(readyInput), { status: "ready_for_proposal", reasons: [] });
});

test("keeps unresolved formal evidence blocked and conditional design explicitly preliminary", () => {
  const unresolved = evidence.map(item => item.evidence_key === "ground_level_roof_photos" ? { ...item, status: "still_needed" } : item);
  assert.equal(evaluateProposalReadiness({ ...readyInput, evidence: unresolved }).status, "needs_photos_or_evidence");
  assert.equal(evaluateProposalReadiness({ ...readyInput, evidence: unresolved, directionRecord: { ...directionRecord, direction: "conditional_design" } }).status, "preliminary_conditional_design_possible");
});

test("routes installer-only checks for specialist review and preserves customer pause/decline decisions", () => {
  const installer = evidence.map(item => item.evidence_key === "installer_site_review" ? { ...item, status: "installer_only" } : item);
  assert.equal(evaluateProposalReadiness({ ...readyInput, evidence: installer }).status, "needs_installer_technical_review");
  assert.equal(evaluateProposalReadiness({ ...readyInput, currentAssessment: null, directionRecord: { direction: "wait" } }).status, "customer_waiting");
  assert.equal(evaluateProposalReadiness({ ...readyInput, currentAssessment: null, directionRecord: { direction: "declined" } }).status, "customer_not_proceeding");
  assert.equal(evaluateProposalReadiness({ ...readyInput, currentAssessment: null, directionRecord: { direction: "different_solution" } }).status, "alternative_assessment_needed");
  assert.equal(evaluateProposalReadiness({ ...readyInput, enquiryOpen: false }).status, "customer_not_proceeding");
});

test("proposals require known clear identity, current consent and no suppression at every lifecycle stage",()=>{
  const authorised={contactConsent:1,doNotContact:0,identityReviewRequired:0};
  assert.equal(proposalCustomerContactPermitted(authorised),true);
  for(const invalid of [
    {contactConsent:0}, {contactConsent:null}, {contactConsent:undefined},
    {doNotContact:1}, {doNotContact:null}, {doNotContact:undefined},
    {identityReviewRequired:1}, {identityReviewRequired:null},{identityReviewRequired:undefined},
  ]){
    const flags={...authorised,...invalid};
    assert.equal(proposalCustomerContactPermitted(flags),false,JSON.stringify(invalid));
    const gate=openSolarCasePackPermission({...flags,readinessStatus:"ready_for_proposal",currentAssessment:assessment});
    assert.equal(gate.allowed,false,JSON.stringify(invalid));
  }
  assert.equal(proposalCustomerContactPermitted({}),false);
  assert.equal(openSolarCasePackPermission({...authorised,readinessStatus:"ready_for_proposal",currentAssessment:assessment}).allowed,true);
});
