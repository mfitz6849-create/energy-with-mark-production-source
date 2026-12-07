import test from "node:test";
import assert from "node:assert/strict";
import { assessmentDeliveryHoldCode, nextAssessmentDeliveryAt } from "../src/index.js";

test("assessment delivery waits at least 20 minutes and selects a 15-minute slot", () => {
  const result = new Date(nextAssessmentDeliveryAt("2026-10-26T00:00:00.000Z"));
  assert.equal(result.toISOString(), "2026-10-26T00:30:00.000Z");
  assert.ok(result.getTime() >= Date.parse("2026-10-26T00:00:00.000Z") + 20 * 60_000);
});

test("assessment delivery moves after-hours approval to the next Melbourne business window", () => {
  assert.equal(
    nextAssessmentDeliveryAt("2026-10-23T06:50:00.000Z"),
    "2026-10-25T22:15:00.000Z",
  );
});

const validRow = () => ({
  do_not_contact: 0,
  contact_consent: 1,
  contact_preference: "email",
  email: "customer@example.test",
  recipient_email: "customer@example.test",
  enquiry_status: "assessment_ready",
  opportunity_stage: "assessment_ready",
  report_sha256: "a".repeat(64),
});

test("valid queued assessment is not held", () => {
  assert.equal(assessmentDeliveryHoldCode(validRow(), false), null);
});

const holdCases = [
  ["suppressed contact", { do_not_contact: 1 }, false, "contact_suppressed"],
  ["withdrawn email permission", { contact_consent: 0 }, false, "email_permission_changed"],
  ["changed recipient", { email: "other@example.test" }, false, "recipient_changed"],
  ["closed enquiry", { enquiry_status: "closed_not_proceeding" }, false, "enquiry_closed"],
  ["declined enquiry", { enquiry_status: "declined" }, false, "enquiry_closed"],
  ["completed enquiry", { enquiry_status: "complete" }, false, "enquiry_closed"],
  ["closed opportunity after approval", { opportunity_stage: "closed_not_proceeding" }, false, "enquiry_closed"],
  ["declined opportunity", { opportunity_stage: "declined" }, false, "enquiry_closed"],
  ["missing opportunity stage", { opportunity_stage: null }, false, "enquiry_closed"],
  ["new customer reply", {}, true, "customer_replied_after_approval"],
  ["invalid report digest", { report_sha256: "bad" }, false, "report_hash_invalid"],
];

for (const [name, changes, hasReply, expected] of holdCases) {
  test(`queued assessment is held for ${name}`, () => {
    assert.equal(assessmentDeliveryHoldCode({ ...validRow(), ...changes }, hasReply), expected);
  });
}
