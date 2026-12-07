import test from "node:test";
import assert from "node:assert/strict";
import { readAssessmentFollowUpDraft } from "../../functions/follow-up-review.js";

const expectedEmail = "casey@example.test";
const details = () => ({
  source: "scheduled_assessment_follow_up",
  assessment_event_id: "assessment:event-1",
  promised_at: "2026-10-26T00:00:00.000Z",
  subject: "Checking in on your Energy With Mark assessment",
  note: "Owner-review email draft (not sent)\nTo: casey@example.test\nSubject: Checking in on your Energy With Mark assessment\n\nHi Casey,\n\nNo pressure to proceed.",
  requires_owner_review: true,
  ai_generated: false,
});

test("owner-only CRM returns a bounded, matching follow-up draft for timeline review", () => {
  const result = readAssessmentFollowUpDraft("assessment_follow_up_prepared", JSON.stringify(details()), expectedEmail);
  assert.ok(result);
  assert.equal(result.subject, details().subject);
  assert.equal(result.requires_owner_review, true);
  assert.equal(result.ai_generated, false);
  assert.match(result.note, /not sent/);
  assert.match(result.note, /Hi Casey/);
});

test("does not expose malformed events, mismatched recipients or unreviewable drafts", () => {
  const valid = details();
  assert.equal(readAssessmentFollowUpDraft("customer_email_received", JSON.stringify(valid), expectedEmail), null);
  assert.equal(readAssessmentFollowUpDraft("assessment_follow_up_prepared", "{", expectedEmail), null);
  assert.equal(readAssessmentFollowUpDraft("assessment_follow_up_prepared", JSON.stringify(valid), "other@example.test"), null);
  assert.equal(readAssessmentFollowUpDraft("assessment_follow_up_prepared", JSON.stringify({ ...valid, requires_owner_review: false }), expectedEmail), null);
  assert.equal(readAssessmentFollowUpDraft("assessment_follow_up_prepared", JSON.stringify({ ...valid, note: "unvalidated text" }), expectedEmail), null);
});
