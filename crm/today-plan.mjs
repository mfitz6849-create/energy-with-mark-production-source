import { buildDayReview, buildTodayPlan } from "./today-plan-policy.mjs?v=20261105-melbourne-task-time1";

const todayList = document.querySelector("#today-list");
const nextAction = document.querySelector("#today-next");
const metrics = document.querySelector("#today-metrics");
const calendarSummary = document.querySelector("#today-calendar-events");
const dayReviewNode = document.querySelector("#day-review");
let latestItems = null;
let latestCalendarEvents = null;

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value;
  return node;
}

function updateMetric(label, value) {
  if (!metrics) return;
  let card = [...metrics.children].find(node => node.lastElementChild?.textContent === label);
  if (!card) {
    card = document.createElement("div");
    card.className = "today-metric";
    card.append(element("strong", "0"), element("span", label));
    metrics.append(card);
  }
  card.firstElementChild.textContent = String(value);
}

function projectMilestoneForAction(action) {
  const value = String(action || "").toLowerCase();
  const routes = [
    [/file manual class a handover/, "installer_handover_filed"],
    [/record expected installation date|record replacement installation date/, "installation_date_recorded"],
    [/confirm actual installation and payment-request status|verify installation status/, "installation_outcome_confirmed"],
    [/aftercare owner review/, "aftercare_owner_review_task_recorded"],
    [/resolve installation issues|route installation issue/, "installer_issue_referred"],
    [/review dispute/, "project_dispute_recorded"],
    [/refer proposed change/, "project_variation_referred"],
    [/review next aftercare step/, "project_exception_resolved"],
    [/verify cancellation/, "project_cancellation_recorded"],
  ];
  return routes.find(([pattern]) => pattern.test(value))?.[1] ?? "";
}

function openCustomerAction(task) {
  const id = task?.id;
  const card = document.getElementById(`crm-enquiry-${id}`);
  if (!card) {
    // Older priority work may be outside the capped CRM list. Open its
    // owner-authenticated focused record instead of dropping the click.
    if (id) window.location.assign("/crm/?focus_enquiry=" + encodeURIComponent(id) + "#crm-enquiry-" + encodeURIComponent(id));
    return;
  }
  card.scrollIntoView({ behavior: "smooth", block: "start" });

  const action = String(task?.item?.next_action || "");
  if (action.startsWith("Energy project:")) {
    const projectPanel = card.querySelector("details.crm-project-milestones");
    const projectForm = projectPanel?.querySelector(".crm-project-milestone-form");
    const milestoneSelect = projectForm?.querySelector('[name="action"]');
    if (projectPanel && projectForm && milestoneSelect) {
      projectPanel.open = true;
      const milestone = projectMilestoneForAction(action);
      if (milestone && [...milestoneSelect.options].some(option => option.value === milestone)) {
        milestoneSelect.value = milestone;
        milestoneSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
      projectForm.scrollIntoView({ behavior: "smooth", block: "center" });
      milestoneSelect.focus({ preventScroll: true });
      return;
    }
  }

  const followUp = document.getElementById(`followup-${id}`);
  if (followUp) {
    followUp.scrollIntoView({ behavior: "smooth", block: "center" });
    followUp.querySelector('[name="next_action"]')?.focus({ preventScroll: true });
    return;
  }
  const firstPanel = card.querySelector("details");
  if (firstPanel) firstPanel.open = true;
}

function renderDayReview(items, events) {
  if (!dayReviewNode || !Array.isArray(items)) return;
  const review = buildDayReview(items, events ?? [], new Date());
  const titles = {
    today_plan: "Today’s work plan",
    midday_catch_up: "Midday catch-up",
    day_end_handover: "End-of-day handover",
    next_business_day_draft: "Next working day draft",
  };
  const calendarText = events === null
    ? "Calendar commitments have not been confirmed in this view."
    : `${review.confirmed_calendar_commitments} confirmed Calendar commitment${review.confirmed_calendar_commitments === 1 ? "" : "s"} today.`;
  const taskText = `${review.open_items} open priority item${review.open_items === 1 ? "" : "s"} in the saved queue: ${review.overdue_items} overdue, ${review.new_enquiries} new enquiries and ${review.owner_reviews} evidence reviews.`;
  const nextText = review.phase === "day_end_handover" || review.phase === "next_business_day_draft"
    ? ` Next working day draft: ${review.next_business_day_items} saved item${review.next_business_day_items === 1 ? "" : "s"} due.`
    : "";
  dayReviewNode.replaceChildren(
    element("h3", titles[review.phase]),
    element("p", `${taskText} ${calendarText}${nextText}`, "crm-meta"),
    element("p", "This summary uses saved CRM status and confirmed Calendar busy items. It does not infer that work was completed, change due dates, or contact customers.", "today-limit"),
  );
}

function renderPlan(items) {
  if (!todayList || !Array.isArray(items)) return;
  latestItems = items;
  const plan = buildTodayPlan(items, new Date());
  renderDayReview(items, latestCalendarEvents);
  updateMetric("New enquiries", plan.filter(task => task.kind === "new_enquiry").length);
  updateMetric("Owner reviews", plan.filter(task => task.kind === "owner_review").length);

  const retainedReviews = [...todayList.children].filter(node =>
    node.classList.contains("legacy-review-task") ||
    [...node.querySelectorAll(".today-task-state")].some(label => label.textContent === "Contact blocked"),
  );
  todayList.replaceChildren();

  if (!plan.length) {
    todayList.append(element("p", "No saved follow-ups, unreviewed new enquiries or evidence decisions need attention.", "crm-empty"));
  } else {
    const visible = plan.slice(0, 10);
    for (const task of visible) {
      const row = document.createElement("article");
      row.className = "today-task";
      const time = task.due
        ? ` · ${new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(task.due)}`
        : "";
      row.append(
        element("span", task.label, `today-task-state${task.label === "Overdue" ? " overdue" : ""}`),
        element("strong", task.item.name || "Customer enquiry"),
        element("span", `${task.detail}${time}`, "today-task-detail"),
      );
      const button = element("button", "Open customer work");
      button.type = "button";
      button.addEventListener("click", () => openCustomerAction(task));
      row.append(button);
      todayList.append(row);
    }
    if (plan.length > visible.length) {
      todayList.append(element("p", `${plan.length - visible.length} more items follow this priority order. Use CRM search to open another record.`, "crm-meta"));
    }
  }

  for (const row of retainedReviews) todayList.append(row);
  if (nextAction) {
    const first = plan[0];
    nextAction.textContent = first
      ? `Next priority: ${first.label.toLowerCase()} — ${first.item.name || "customer enquiry"}`
      : retainedReviews.length
        ? "Historical records remain internal-review only; contact is blocked."
        : "No saved owner work is currently due.";
  }
}

function renderCalendar(events, error) {
  latestCalendarEvents = error ? null : events;
  if (latestItems) renderDayReview(latestItems, latestCalendarEvents);
  if (!calendarSummary) return;
  calendarSummary.replaceChildren(element("h3", "Today’s confirmed Calendar commitments"));
  if (error) {
    calendarSummary.append(element("p", `Calendar could not be checked (${error}). Do not treat this work order as Calendar availability.`, "crm-meta"));
    return;
  }
  if (!events.length) {
    calendarSummary.append(element("p", "No confirmed events were returned for today. Calendar event details remain private.", "crm-meta"));
    return;
  }
  for (const event of events) {
    const start = new Date(event.start);
    const end = new Date(event.end);
    const time = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", hour: "numeric", minute: "2-digit" });
    const category = event.category === "confirmed_consultation"
      ? "Confirmed consultation"
      : event.category === "owner_absence" ? "Owner unavailable" : "Busy commitment";
    calendarSummary.append(element("p", `${event.all_day ? "All day" : `${time.format(start)}–${time.format(end)}`} · ${category} · details hidden`, "crm-meta"));
  }
}

async function loadPlan() {
  if (!todayList) return;
  try {
    const response = await fetch("/api/crm/enquiries", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(body.items)) return;
    if (todayList.children.length) renderPlan(body.items);
    else {
      const observer = new MutationObserver(() => {
        if (!todayList.children.length) return;
        observer.disconnect();
        renderPlan(body.items);
      });
      observer.observe(todayList, { childList: true });
      window.setTimeout(() => observer.disconnect(), 5000);
    }
  } catch {
    // Keep the CRM's existing Today view intact when the authenticated read is unavailable.
  }
}

async function loadCalendar() {
  if (!calendarSummary) return;
  try {
    const response = await fetch("/api/crm/calendar/events", { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(body.events)) {
      renderCalendar([], body.error || "unavailable");
      return;
    }
    renderCalendar(body.events, null);
  } catch {
    renderCalendar([], "unavailable");
  }
}

loadPlan();
loadCalendar();


window.addEventListener("ewm:crm-changed", () => { void loadPlan(); });
