// Completed and declined cases remain in CRM history, not today's open queue.
const CLOSED = new Set(["closed", "closed_not_proceeding", "declined", "complete"]);
const OWNER_REVIEW_PROGRESS = new Set(["awaiting_owner_review", "identity_or_technical_issue", "missing_pages"]);

function parseSavedInstant(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  // D1 CURRENT_TIMESTAMP is a UTC instant even though SQLite stores it without an offset.
  const sqlTimestamp = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(raw);
  const date = new Date(sqlTimestamp ? `${sqlTimestamp[1]}T${sqlTimestamp[2]}Z` : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function melbourneDayKey(value) {
  const date = parseSavedInstant(value);
  if (!date) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Build an ordered internal owner queue from saved CRM facts; never schedules or contacts customers. */
export function buildTodayPlan(enquiries, now = new Date()) {
  const today = melbourneDayKey(now);
  const plan = [];

  for (const item of Array.isArray(enquiries) ? enquiries : []) {
    const status = String(item.status || "").trim().toLowerCase();
    if (CLOSED.has(status) || CLOSED.has(String(item.stage || "").trim().toLowerCase())) continue;

    const action = String(item.next_action || "").trim();
    const due = parseSavedInstant(item.next_action_at);
    const dueKey = due && !Number.isNaN(due.getTime()) ? melbourneDayKey(due) : "";
    const progress = String(item.customer_progress || "").trim().toLowerCase();
    const isDefaultNewReview = status === "new" && action.toLowerCase() === "review enquiry";

    let kind;
    let priority;
    let label;
    let detail;
    if (dueKey && dueKey < today) {
      kind = "due_action";
      priority = 0;
      label = "Overdue";
      detail = action || "Review the saved owner action";
    } else if (isDefaultNewReview) {
      kind = "new_enquiry";
      priority = 1;
      label = "New enquiry";
      detail = "Review the enquiry and choose a permission-aware next step. No customer message is sent from Today.";
    } else if (dueKey === today) {
      kind = "due_action";
      priority = 0;
      label = "Due today";
      detail = action || "Review the saved owner action";
    } else if (OWNER_REVIEW_PROGRESS.has(progress)) {
      kind = "owner_review";
      priority = 3;
      label = "Owner review";
      detail = progress === "awaiting_owner_review"
        ? "Review the assessment evidence and record the owner decision."
        : progress === "missing_pages"
          ? "Review the evidence gap and choose the next approved step."
          : "Resolve the identity or technical issue before advancing the enquiry.";
    } else if (dueKey) {
      kind = "follow_up";
      priority = 2;
      label = "Upcoming";
      detail = action || "Review the saved owner action";
    } else if (status === "new") {
      kind = "new_enquiry";
      priority = 1;
      label = "New enquiry";
      detail = "Review the enquiry and choose a permission-aware next step. No customer message is sent from Today.";
    } else {
      continue;
    }

    plan.push({
      id: String(item.id || ""),
      item,
      kind,
      priority,
      label,
      detail,
      due: due && !Number.isNaN(due.getTime()) ? due : null,
    });
  }

  return plan.sort((a, b) => a.priority - b.priority
    || (a.due?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.due?.getTime() ?? Number.MAX_SAFE_INTEGER)
    || String(a.item.name || "").localeCompare(String(b.item.name || ""), "en-AU"));
}



function nextMelbourneBusinessDayKey(value) {
  const base = parseSavedInstant(value);
  if (!base) return "";
  const next = new Date(Date.UTC(
    Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", year: "numeric" }).format(base)),
    Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", month: "2-digit" }).format(base)) - 1,
    Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", day: "2-digit" }).format(base)),
  ));
  next.setUTCDate(next.getUTCDate() + 1);
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6) next.setUTCDate(next.getUTCDate() + 1);
  return melbourneDayKey(next);
}

function melbourneMinutes(value) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(value).map(part => [part.type, part.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}

/** Summarize the saved owner queue for a midday catch-up or end-of-day review. */
export function buildDayReview(enquiries, confirmedCalendarEvents = [], now = new Date()) {
  const today = melbourneDayKey(now);
  const nextBusinessDay = nextMelbourneBusinessDayKey(now);
  const plan = buildTodayPlan(enquiries, now);
  const openItems = plan.filter(task => !task.due || melbourneDayKey(task.due) <= today);
  const nextDayItems = plan.filter(task => task.due && melbourneDayKey(task.due) === nextBusinessDay);
  const minutes = melbourneMinutes(now);
  const phase = minutes < 11 * 60 + 30
    ? "today_plan"
    : minutes < 14 * 60
      ? "midday_catch_up"
      : minutes < 16 * 60 + 30
        ? "day_end_handover"
        : "next_business_day_draft";
  return {
    phase,
    today,
    next_business_day: nextBusinessDay,
    open_items: openItems.length,
    overdue_items: openItems.filter(task => task.label === "Overdue").length,
    new_enquiries: plan.filter(task => task.kind === "new_enquiry").length,
    owner_reviews: plan.filter(task => task.kind === "owner_review").length,
    next_business_day_items: nextDayItems.length,
    confirmed_calendar_commitments: Array.isArray(confirmedCalendarEvents) ? confirmedCalendarEvents.length : null,
  };
}
