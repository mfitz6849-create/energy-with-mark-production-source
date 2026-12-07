import { melbourneLocalInstant } from "./daily-plan-policy.mjs";

function formatMelbourneLocal(instant) {
  const parsed = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(instant || "") ? instant.replace(" ", "T") + "Z" : instant;
  if (!parsed || Number.isNaN(Date.parse(parsed))) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(parsed)).map(p => [p.type,p.value]));
  return parts.year + "-" + parts.month + "-" + parts.day + "T" + parts.hour + ":" + parts.minute;
}
function toMelbourneInstant(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  return match ? melbourneLocalInstant(match[1], Number(match[2]), Number(match[3])) : null;
}
async function updateCustomerTask(payload) {
  const response = await fetch("/api/crm/enquiries", {
    method: "PATCH", credentials: "same-origin", cache: "no-store",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The customer action could not be saved.");
  await loadToday();
  root?.prepend(element("p", "Customer action saved to the CRM timeline.", "crm-meta"));
  window.dispatchEvent(new Event("ewm:crm-changed"));
  return result;
}
function addTaskControls(li,item) {
  const details = document.createElement("details");
  details.className = "today-owner-actions";
  const toggle = element("summary", "Update this customer action");
  details.append(toggle);
  const form = document.createElement("form");
  form.className = "today-owner-next-action";
  const actionLabel = element("label", "Next action");
  const action = document.createElement("input");
  action.name = "next_action";
  action.type = "text";
  action.required = true;
  action.maxLength = 240;
  action.value = item.saved_action_text || "";
  actionLabel.append(action);
  const dueLabel = element("label", "Due (Melbourne time)");
  const due = document.createElement("input");
  due.name = "next_action_at";
  due.type = "datetime-local";
  due.required = true;
  due.value = formatMelbourneLocal(item.scheduled_at);
  dueLabel.append(due);
  const button = element("button", "Save next action");
  button.type = "submit";
  const feedback = element("p", "", "crm-meta");
  feedback.setAttribute("role", "status");
  form.append(actionLabel, dueLabel, button, feedback);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const date = toMelbourneInstant(due.value);
    if (!date || !action.value.trim()) {
      feedback.textContent = "Choose a valid action and Melbourne date.";
      return;
    }
    button.disabled = true;
    feedback.textContent = "Saving owner action…";
    try {
      await updateCustomerTask({
        enquiry_id: item.id, next_action: action.value.trim(), next_action_at: date,
      });
      feedback.textContent = "Saved to the customer record.";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "Could not save the action.";
      button.disabled = false;
    }
  });
  details.append(form);

  if (item.saved_action && item.saved_action_text && item.scheduled_at) {
    const complete = document.createElement("form");
    complete.className = "today-owner-completion";
    complete.dataset.requestId = crypto.randomUUID();
    const outcomeLabel = element("label", "What happened? (your report, not provider-confirmed)");
    const outcome = document.createElement("textarea");
    outcome.name = "completion_summary";
    outcome.maxLength = 1000;
    outcome.minLength = 3;
    outcome.required = true;
    outcome.rows = 2;
    outcomeLabel.append(outcome);
    const replaceLabel = element("label", "Following action");
    const replacement = document.createElement("input");
    replacement.name = "next_action";
    replacement.maxLength = 240;
    replacement.required = true;
    replaceLabel.append(replacement);
    const replaceDueLabel = element("label", "Following action due (Melbourne time)");
    const replaceDue = document.createElement("input");
    replaceDue.name = "next_action_at";
    replaceDue.type = "datetime-local";
    replaceDue.required = true;
    replaceDueLabel.append(replaceDue);
    const completeButton = element("button", "Record completed and set next action");
    completeButton.type = "submit";
    const completionStatus = element("p", "", "crm-meta");
    completionStatus.setAttribute("role", "status");
    complete.append(outcomeLabel, replaceLabel, replaceDueLabel, completeButton, completionStatus);
    complete.addEventListener("submit", async event => {
      event.preventDefault();
      const nextDate = toMelbourneInstant(replaceDue.value);
      if (!nextDate || !outcome.value.trim() || !replacement.value.trim()) {
        completionStatus.textContent = "Record the result and a valid following action and due date.";
        return;
      }
      completeButton.disabled = true;
      completionStatus.textContent = "Recording owner-reported result…";
      try {
        const result = await updateCustomerTask({
          enquiry_id: item.id,
          complete_action: true,
          completed_action: item.saved_action_text,
          completed_due_at: item.scheduled_at,
          completion_summary: outcome.value.trim(),
          next_action: replacement.value.trim(),
          next_action_at: nextDate,
          request_id: complete.dataset.requestId,
        });
        completionStatus.textContent = result.already_recorded
          ? "This result is already recorded."
          : "Completed action and next step recorded in CRM.";
      } catch (error) {
        completionStatus.textContent = error instanceof Error ? error.message : "Could not record the result.";
        completeButton.disabled = false;
      }
    });
    details.append(complete);
  }
  li.append(details);
}

const root = document.querySelector("#today-summary-verified");

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value ?? "";
  return node;
}
async function loadToday() {
  if (!root) return;
  try {
    const response = await fetch("/api/crm/today-summary", {
      credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Recorded CRM Today information is unavailable.");
    root.replaceChildren(element("h3", "Recorded customer work · " + (data.day || "Melbourne today")));
    const metrics = document.createElement("div");
    metrics.className = "today-verified-metrics";
    const measures = [
      ["New enquiries", data.new_enquiries_today?.count],
      ["Active contacts", data.active_contacts?.count],
      ["Active properties", data.active_properties?.count],
      ["Active opportunities", data.active_opportunities?.count],
      ["Proposals awaiting decisions", data.proposals_without_recorded_acceptance?.count],
    ];
    for (const [name, count] of measures) {
      const box = document.createElement("div");
      box.append(element("strong", count == null ? "Unverified" : String(count)));
      box.append(element("span", name));
      metrics.append(box);
    }
    root.append(metrics, element("h4", "Next customer actions"));
    const items = data.ordered_plan?.items;
    if (!Array.isArray(items) || !items.length) {
      root.append(element("p", "No recorded CRM actions currently meet the ranking rules.", "crm-meta"));
    } else {
      const list = document.createElement("ol");
      list.className = "today-verified-actions";
      for (const item of items) {
        const li = document.createElement("li");
        const link = element("a", String(item.name || "Customer") + " · " + String(item.action || "Review enquiry"));
        // The ordinary CRM list is capped at 200. A priority item may be
        // older than that list, so use the owner-authenticated focused read.
        link.href = "/crm/?focus_enquiry=" + encodeURIComponent(item.id) + "#crm-enquiry-" + encodeURIComponent(item.id);
        li.append(link, element("small", item.reason || ""));
        addTaskControls(li, item);
        list.append(li);
      }
      root.append(list);
    }
    root.append(element("p", data.plan_basis || "Suggested priorities only; no saved actions or Calendar events are moved.", "crm-meta"));
    if (data.appointments?.status === "unavailable") {
      root.append(element("p", "Confirmed Calendar appointment count has not been verified.", "crm-meta"));
    }
  } catch (error) {
    root.replaceChildren(element("p", error instanceof Error ? error.message : "Today summary unavailable.", "crm-meta"));
  }
}
if (root) void loadToday();
window.addEventListener("ewm:crm-changed", () => { void loadToday(); });
