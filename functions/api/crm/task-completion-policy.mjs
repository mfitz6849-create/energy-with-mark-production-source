const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const legacyInstant = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
function validSavedDue(value) {
  const normalized = legacyInstant.test(value) ? value.replace(" ", "T") + "Z" : value;
  return (instant.test(value) || legacyInstant.test(value)) && Number.isFinite(Date.parse(normalized));
}

export function validateOwnerTaskCompletion(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value.complete_action !== true) {
    return { error: "Choose a valid owner task completion." };
  }
  if (value.do_not_contact !== undefined || value.customer_progress !== undefined || value.owner_note !== undefined) {
    return { error: "Save contact preferences and customer progress separately from task completion." };
  }
  const id = typeof value.enquiry_id === "string" ? value.enquiry_id.trim() : "";
  const requestId = typeof value.request_id === "string" ? value.request_id.trim() : "";
  const completed = typeof value.completed_action === "string" ? value.completed_action.trim() : "";
  const expectedDue = typeof value.completed_due_at === "string" ? value.completed_due_at.trim() : "";
  const outcome = typeof value.completion_summary === "string" ? value.completion_summary.trim() : "";
  const next = typeof value.next_action === "string" ? value.next_action.trim() : "";
  const due = typeof value.next_action_at === "string" ? value.next_action_at.trim() : "";
  if (!uuid.test(id) || !uuid.test(requestId)) return { error: "Reload Today to obtain a valid customer and save reference." };
  if (!completed || completed.length > 240 || !validSavedDue(expectedDue)) {
    return { error: "This task has changed. Reload Today and review its saved due date." };
  }
  if (outcome.length < 3 || outcome.length > 1000) return { error: "Record what happened in 3–1000 characters." };
  if (!next || next.length > 240 || next.toLocaleLowerCase() === completed.toLocaleLowerCase()) {
    return { error: "Enter a different next action. Open opportunities require a saved next action." };
  }
  if (!instant.test(due) || !Number.isFinite(Date.parse(due))) return { error: "Give the replacement action a valid date and time." };
  return { id, requestId, completed, expectedDue, outcome, next, due };
}
