const container = document.querySelector("#anonymous-activity");
const status = document.querySelector("#anonymous-activity-status");
const totals = document.querySelector("#anonymous-activity-totals");
const days = document.querySelector("#anonymous-activity-days");

const labels = new Map([
  ["calculator_start", "Quick check started"],
  ["calculator_complete", "Quick check completed"],
  ["assessment_selected", "Assessment selected"],
  ["sunspot_selected", "Solar detail selected"],
  ["contact_selected", "Contact selected"],
  ["detailed_calculator_selected", "Detailed calculator selected"],
  ["battery_comparison_selected", "Battery comparison selected"],
  ["detailed_calculator_start", "Detailed calculator started"],
  ["detailed_calculator_complete", "Detailed calculator completed"],
  ["detailed_calculator_error", "Detailed calculator error"],
  ["calculator_error", "Quick check error"],
  ["calculator_pdf_download", "PDF downloaded"],
]);

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = String(text);
  if (className) element.className = className;
  return element;
}

function render(data) {
  if (!container || !totals || !days) return;
  totals.replaceChildren();
  const total = node("div", undefined, "today-metric");
  total.append(node("span", "Events in the last 30 days"), node("strong", Number(data.total_events || 0).toLocaleString("en-AU")));
  totals.append(total);
  for (const item of Array.isArray(data.event_counts) ? data.event_counts : []) {
    if (!labels.has(item.event_name)) continue;
    const card = node("div", undefined, "today-metric");
    card.append(node("span", labels.get(item.event_name)), node("strong", Number(item.count || 0).toLocaleString("en-AU")));
    totals.append(card);
  }
  days.replaceChildren();
  const table = node("table", undefined, "activity-days-table");
  const head = node("thead");
  const heading = node("tr");
  heading.append(node("th", "Day (UTC)"), node("th", "Anonymous events"));
  head.append(heading);
  const body = node("tbody");
  for (const item of Array.isArray(data.daily_counts) ? data.daily_counts : []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.day)) continue;
    const row = node("tr");
    row.append(node("td", item.day), node("td", Number(item.count || 0).toLocaleString("en-AU")));
    body.append(row);
  }
  if (!body.children.length) {
    const row = node("tr");
    const cell = node("td", "No anonymous calculator activity recorded in this period.");
    cell.colSpan = 2;
    row.append(cell);
    body.append(row);
  }
  table.append(head, body);
  days.append(table);
}

async function load() {
  if (!container || !status) return;
  try {
    const response = await fetch("/api/crm/anonymous-activity", { cache: "no-store", credentials: "same-origin" });
    const data = await response.json();
    if (!response.ok) throw new Error("activity_unavailable");
    render(data);
    status.textContent = "Anonymous counts only. No names, emails, calculator answers, addresses or contact identities are included.";
  } catch {
    status.textContent = "Sign in to the owner CRM to view anonymous website activity.";
  }
}

load();

