const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? ""));

export function readAssessmentFollowUpDraft(eventType, detailsJson, expectedEmail) {
  if (eventType !== "assessment_follow_up_prepared" || !validEmail(expectedEmail)
    || typeof detailsJson !== "string" || detailsJson.length > 5000) return null;
  let details;
  try { details = JSON.parse(detailsJson); } catch { return null; }
  if (!details || typeof details !== "object" || Array.isArray(details)
    || details.source !== "scheduled_assessment_follow_up"
    || details.requires_owner_review !== true
    || typeof details.ai_generated !== "boolean") return null;

  const subject = details.subject;
  const note = details.note;
  const promisedAt = details.promised_at;
  const assessmentEventId = details.assessment_event_id;
  if (typeof subject !== "string" || subject.length < 1 || subject.length > 200
    || typeof note !== "string" || note.length < 1 || note.length > 3500
    || typeof promisedAt !== "string" || !Number.isFinite(Date.parse(promisedAt))
    || typeof assessmentEventId !== "string" || assessmentEventId.length < 1 || assessmentEventId.length > 100) return null;

  const recipient = expectedEmail.trim().toLowerCase();
  const prefix = "Owner-review email draft (not sent)\nTo: ";
  if (!note.startsWith(prefix)) return null;
  const endRecipient = note.indexOf("\nSubject: ", prefix.length);
  if (endRecipient < 0 || note.slice(prefix.length, endRecipient).trim().toLowerCase() !== recipient) return null;
  if (note.slice(endRecipient + "\nSubject: ".length).split("\n", 1)[0] !== subject) return null;

  return {
    subject,
    note,
    promised_at: promisedAt,
    assessment_event_id: assessmentEventId,
    requires_owner_review: true,
    ai_generated: details.ai_generated,
  };
}
