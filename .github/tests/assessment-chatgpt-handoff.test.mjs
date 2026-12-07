import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ASSESSMENT_AI_CONSENT_SCOPE,
  ASSESSMENT_AI_CONSENT_VERSION,
  buildAssessmentAiHandoff,
  hasAssessmentAiHandoffConsent,
} from "../../functions/assessment-ai-handoff.js";

const root = new URL("../../", import.meta.url);

test("ChatGPT assessment permission requires a recorded, versioned opt-in for the exact purpose", () => {
  const allowed = JSON.stringify({
    allowed: true,
    scope: ASSESSMENT_AI_CONSENT_SCOPE,
    consent_text_version: ASSESSMENT_AI_CONSENT_VERSION,
    recorded_at: "2026-10-26T00:00:00.000Z",
  });
  assert.equal(hasAssessmentAiHandoffConsent(allowed), true);
  assert.equal(hasAssessmentAiHandoffConsent(JSON.stringify({ ...JSON.parse(allowed), allowed: false })), false);
  assert.equal(hasAssessmentAiHandoffConsent(JSON.stringify({ ...JSON.parse(allowed), scope: "marketing" })), false);
  assert.equal(hasAssessmentAiHandoffConsent("not-json"), false);
  assert.equal(hasAssessmentAiHandoffConsent(null), false);
});

test("ChatGPT handoff excludes direct identifiers, street/postcode, correspondence and bill files", () => {
  const handoff = buildAssessmentAiHandoff({
    record: { enquiry_id: "private-enquiry-id", reference: "EWM-PRIVATE", person_id: "private-person-id" },
    customer: { name: "Private Name", email: "private@example.com", phone: "0400000000" },
    objective: { interest: "Free personal energy assessment", customer_message: "Review my daytime use." },
    site: { type: "home", name: "Private House", address: "1 Private Street", suburb_or_town: "Exampleton", state_or_territory: "VIC", postcode: "3999" },
    calculator_and_tariff_inputs: { snapshot: {
      inputs: { property_type: "home", postcode: "3999", bill_total: 900, bill_days: 90, kwh_period: 1300, tariff_type: "flat", email: "private@example.com" },
      estimate: { status: "estimate", annual_bill_aud: 3650, scenarios: [{ label: "Solar", size_kw: 6.6, annual_savings_range_aud: [500, 700] }] },
    } },
    bill_review: { status: "owner_review_required", facts: [{ retailer: "Example" }] },
    source_documents: [{ id: "file-id", filename: "private-bill.pdf", content_included: true }],
    correspondence_history: { messages: [{ body_text: "private email" }] },
    proposal_evidence_request: {
      status: "owner_review_required",
      received_evidence: [{ key: "uploaded_source_documents", title: "1 uploaded bill or site document", status: "received_contents_not_reviewed", verified: false, filename: "private-bill.pdf" }],
      requested_evidence: [{ title: "A safe switchboard photo", key: "safe_switchboard_overview", why_needed: "Identify questions.", safe_method: "photo_from_ground", safety: "Keep covers closed." }],
    },
    assessment_readiness: { installer_only_checks: ["Roof suitability"] },
  }, "handoff-test-id", "2026-10-26T00:01:00.000Z");

  const serialized = JSON.stringify(handoff);
  for (const secret of ["Private Name", "private@example.com", "0400000000", "Private House", "1 Private Street", "3999", "private-enquiry-id", "EWM-PRIVATE", "private-bill.pdf", "private email"])
    assert.equal(serialized.includes(secret), false, `handoff leaked ${secret}`);
  assert.equal(handoff.customer_request.statement, null);
  assert.deepEqual(handoff.calculator_inputs, { property_type: "home", bill_total: 900, bill_days: 90, kwh_period: 1300, tariff_type: "flat" });
  assert.deepEqual(handoff.bill_evidence.verified_facts, []);
  assert.deepEqual(handoff.proposal_readiness.received_evidence, []);
  assert.deepEqual(handoff.proposal_readiness.requested_evidence, []);
  assert.equal(handoff.bill_evidence.file_contents_included, false);
  assert.equal(handoff.bill_evidence.extracted_text_included, false);
  assert.deepEqual(handoff.indicative_estimate.scenarios[0].annual_savings_range_aud, [500, 700]);
});

test("assessment intake exposes optional AI sharing separately from the required service response permission", async () => {
  const [form, script, endpoint, crmApi, crmUi, privacy, workerPackage, testRunner] = await Promise.all([
    readFile(new URL("free-assessment/index.html", root), "utf8"),
    readFile(new URL("calculator.js", root), "utf8"),
    readFile(new URL("functions/api/enquiries.ts", root), "utf8"),
    readFile(new URL("functions/api/crm/enquiries.ts", root), "utf8"),
    readFile(new URL("crm.js", root), "utf8"),
    readFile(new URL("privacy/index.html", root), "utf8"),
    readFile(new URL("workers/energy-with-mark-follow-up/package.json", root), "utf8"),
    readFile(new URL("workers/energy-with-mark-follow-up/scripts/run-test-groups.mjs", root), "utf8"),
  ]);
  assert.match(form, /name="consent" type="checkbox" value="yes" required/);
  const homepage = await readFile(new URL("free-assessment/index.html", root), "utf8");
  const homepageScript = await readFile(new URL("site.js", root), "utf8");
  assert.match(homepage, /id="assessment-ai-choice" class="form-help" hidden/);
  assert.doesNotMatch(homepage, /name="assessment_ai_handoff_consent" type="checkbox"/);
  assert.match(homepage, /You can ask me not to use AI-assisted drafting/);
  assert.doesNotMatch(homepageScript, /assessmentAiCheckbox/);
  assert.match(homepageScript, /assessmentAiChoice\.hidden = !selected/);
  assert.doesNotMatch(form, /name="assessment_ai_handoff_consent" type="checkbox"/);
  assert.doesNotMatch(script, /assessment_ai_handoff_consent: fields\.assessment_ai_handoff_consent/);
  assert.match(endpoint, /"Free personal energy assessment"/);
  assert.match(endpoint, /customer_assessment_chatgpt_handoff_permission/);
  assert.match(crmApi, /assessmentAiSharingDecision/);
  assert.match(crmUi, /handoff=chatgpt/);
  assert.match(privacy, /Original electricity bills or identifiable information/);
  assert.match(workerPackage, /run-test-groups\.mjs/);
  assert.match(testRunner, /assessment-chatgpt-handoff\.test\.mjs/);
});

test("ChatGPT handoff route checks consent before loading the customer assessment record", async () => {
  const source = await readFile(new URL("functions/api/crm/assessment-brief.ts", root), "utf8");
  const gate = source.indexOf("if (chatGptHandoff)");
  const customerLookup = source.indexOf("SELECT e.id, e.reference");
  assert.ok(gate >= 0 && customerLookup > gate);
  assert.match(source, /assessmentAiSharingDecision\(permission\?\.details_json\)/);
  assert.match(source, /assessment_chatgpt_handoff_prepared/);
  assert.match(source, /automatic_external_send: false/);
  assert.match(source, /received_contents_not_reviewed/);
  assert.match(source, /safe_switchboard_overview/);
  assert.match(source, /covers left closed/);
});

test("revision handoff carries the exact prior report hash and redacts customer identifiers from owner direction", () => {
  const previousHash = "a".repeat(64);
  const handoff = buildAssessmentAiHandoff({
    record: { reference: "EWM-PRIVATE" },
    customer: { name: "Casey Example", email: "casey@example.com", phone: "0412 345 678" },
    site: { name: "Private House", address: "12 Example Road", postcode: "3000" },
    owner_revision_context: {
      previous_report_sha256: previousHash,
      requested_at: "2026-10-27T07:00:00.000Z",
      instruction: "Correct the annual savings explanation for Casey Example at casey@example.com, 0412 345 678, 12 Example Road, postcode 3000. Keep the recommendation source-backed.",
    },
  }, "revision-handoff-test", "2026-10-27T07:01:00.000Z");

  assert.equal(handoff.revision_request.previous_report_sha256, previousHash);
  assert.equal(handoff.revision_request.requested_at, "2026-10-27T07:00:00.000Z");
  assert.match(handoff.revision_request.owner_direction, /Obtain separately redacted correction directions/);
  const serialized = JSON.stringify(handoff);
  for (const secret of ["Casey Example", "casey@example.com", "0412 345 678", "12 Example Road", "3000", "EWM-PRIVATE"])
    assert.equal(serialized.includes(secret), false, `revision handoff leaked ${secret}`);
});
test("assessment report return rejects a handoff superseded by newer bill or customer evidence", async () => {
  const source = await readFile(new URL("functions/api/crm/assessment-report.ts", root), "utf8");
  assert.match(source, /prepared_at:event\.occurred_at/);
  assert.match(source, /customer_bill_documents_received/);
  assert.match(source, /owner_bill_document_removed/);
  assert.match(source, /lark_mail_messages m JOIN enquiries e/);
  assert.match(source, /Prepare a fresh brief before returning a report/);
});
