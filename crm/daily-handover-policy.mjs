const MELBOURNE = "Australia/Melbourne";

function localHour(date) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: MELBOURNE,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = Number(parts.find(part => part.type === "hour")?.value);
  return Number.isInteger(value) ? value : null;
}

function safeCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function firstItem(value) {
  const item = Array.isArray(value?.items) ? value.items[0] : null;
  if (!item || typeof item.id !== "string" || !item.id) return null;
  return {
    id: item.id,
    name: typeof item.name === "string" && item.name ? item.name : "Customer",
    action: typeof item.action === "string" && item.action ? item.action : "Review the saved customer action",
  };
}

/** Derive a plain workday handover from owner-authenticated CRM summary data. */
export function buildDailyHandover(summary, now = new Date()) {
  const hour = localHour(now);
  const phase = hour !== null && hour >= 16
    ? "End-of-day handover"
    : hour !== null && hour >= 11
      ? "Midday catch-up"
      : "Current workday handover";
  const recorded = Array.isArray(summary?.recorded_activity_today?.items)
    ? summary.recorded_activity_today.items
    : [];
  const ownerReportedResults = recorded.filter(item => item?.label === "Owner-reported task result recorded").length;
  const dueToday = safeCount(summary?.actions_due_today?.count);
  const overdue = safeCount(summary?.overdue_actions?.count);
  const tomorrow = safeCount(summary?.actions_due_tomorrow?.count);
  const next = firstItem(summary?.ordered_plan);
  const day = typeof summary?.day === "string" ? summary.day : "today";
  return {
    day,
    phase,
    ownerReportedResults,
    dueToday,
    overdue,
    tomorrow,
    next,
    summary: `${phase} for ${day}: ${ownerReportedResults} owner-reported task result${ownerReportedResults === 1 ? "" : "s"} recorded; ${dueToday} saved action${dueToday === 1 ? "" : "s"} due today. Review any overdue commitments before finishing the day.`,
  };
}
