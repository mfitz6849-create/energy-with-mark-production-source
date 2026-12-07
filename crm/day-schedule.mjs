import { buildDailyWorkPlan, melbourneLocalInstant } from "./daily-plan-policy.mjs";
import { buildDailyHandover } from "./daily-handover-policy.mjs";

const root = document.querySelector("#owner-workday-panel");
const handover = document.querySelector("#owner-workday-handover");
const button = document.querySelector("#owner-workday-plan");
const status = document.querySelector("#owner-workday-status");
const schedule = document.querySelector("#owner-workday-schedule");
let summary = null;

function message(node, content) {
  if (node) node.textContent = content;
}
function make(tag, content, className) {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}
function displayTime(value) {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", hour: "numeric", minute: "2-digit",
  }).format(new Date(value));
}
async function verifiedJSON(url) {
  const response = await fetch(url, {
    credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Verified owner information is unavailable.");
  return body;
}
function renderHandover(data) {
  const report = buildDailyHandover(data, new Date());
  message(handover, report.summary +
    " Overdue: " + report.overdue + ". Due tomorrow: " + report.tomorrow +
    ". Next customer action: " + (report.next?.action || "None recorded") +
    ". Outcomes marked owner-reported are not provider-confirmed.");
}
async function refresh() {
  if (!root) return;
  summary = null;
  if (button) button.disabled = true;
  try {
    const data = await verifiedJSON("/api/crm/today-summary");
    if (!Array.isArray(data.ordered_plan?.items) || !/^\d{4}-\d{2}-\d{2}$/.test(data.day ?? "")) {
      throw new Error("A verified Today work plan is not available.");
    }
    summary = data;
    renderHandover(data);
    if (button) button.disabled = false;
  } catch (error) {
    message(handover, error instanceof Error ? error.message : "Today workday data unavailable.");
    message(status, "No schedule will be generated from unverified CRM data.");
  }
}
function renderPlan(plan) {
  schedule.replaceChildren();
  for (const block of plan.blocks) {
    const item = document.createElement("li");
    item.className = "owner-workday-" + block.type;
    const label = block.type === "task"
      ? displayTime(block.start) + "–" + displayTime(block.end) + " · " + block.label + " · " + block.action
      : displayTime(block.start) + "–" + displayTime(block.end) + " · " + block.label;
    if (block.type === "task") {
      const link = make("a", label);
      // The workday planner is based on the complete owner priority query,
      // while the main CRM list shows only 200 records. Use its exact focused
      // read so older urgent customer work remains navigable.
      link.href = "/crm/?focus_enquiry=" + encodeURIComponent(block.id) + "#crm-enquiry-" + encodeURIComponent(block.id);
      item.append(link);
    } else {
      item.textContent = label;
    }
    schedule.append(item);
  }
  for (const unscheduled of plan.unscheduled) {
    schedule.append(make("li", "Not scheduled: " + unscheduled.label + " · " + unscheduled.action));
  }
  if (!plan.blocks.length && !plan.unscheduled.length) {
    schedule.append(make("li", "No further work is currently recorded for today."));
  }
  schedule.append(make("li", plan.basis));
}
async function suggest() {
  if (!summary || !button || !schedule) return;
  button.disabled = true;
  schedule.replaceChildren();
  message(status, "Checking Calendar and private unavailable times…");
  try {
    // Read the owner summary afresh immediately before preparing a schedule.
    const data = await verifiedJSON("/api/crm/today-summary");
    if (!Array.isArray(data.ordered_plan?.items) || !/^\d{4}-\d{2}-\d{2}$/.test(data.day ?? "")) {
      throw new Error("Current CRM obligations could not be verified.");
    }
    summary = data;
    renderHandover(data);
    const now = new Date();
    const finish = melbourneLocalInstant(data.day, 16, 30);
    if (!finish || Date.parse(finish) <= now.getTime()) {
      throw new Error("This Melbourne workday has finished. Review the saved tasks for the next workday.");
    }
    const query = new URLSearchParams({ start: now.toISOString(), end: finish });
    const availability = await verifiedJSON("/api/crm/calendar/availability?" + query.toString());
    if (!Array.isArray(availability.busy)) throw new Error("Calendar busy intervals are not available.");
    const plan = buildDailyWorkPlan({
      day: data.day, items: data.ordered_plan.items, busy: availability.busy, now,
    });
    if (plan.error) throw new Error(plan.error);
    renderPlan(plan);
    message(status, "Suggested remaining day using verified busy periods. No tasks, appointments or messages were changed.");
  } catch (error) {
    schedule.replaceChildren();
    message(status, error instanceof Error ? error.message : "A verified daily schedule is unavailable.");
  } finally {
    button.disabled = !summary;
  }
}

button?.addEventListener("click", () => { void suggest(); });
window.addEventListener("ewm:crm-changed", () => {
  if (schedule) schedule.replaceChildren();
  message(status, "CRM action updated. Request a fresh plan if you need new times.");
  void refresh();
});
if (root && handover && button && status && schedule) void refresh();
