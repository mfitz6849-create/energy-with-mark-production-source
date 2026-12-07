export const ANONYMOUS_ACTIVITY_EVENT_NAMES = Object.freeze([
  "calculator_start",
  "calculator_complete",
  "assessment_selected",
  "sunspot_selected",
  "contact_selected",
  "detailed_calculator_selected",
  "battery_comparison_selected",
  "detailed_calculator_start",
  "detailed_calculator_complete",
  "detailed_calculator_error",
  "calculator_error",
  "calculator_pdf_download",
]);

const ALLOWED = new Set(ANONYMOUS_ACTIVITY_EVENT_NAMES);

function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function summarizeAnonymousEvents(rows) {
  const byName = Object.fromEntries(ANONYMOUS_ACTIVITY_EVENT_NAMES.map(name => [name, 0]));
  const byDay = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = typeof row?.event_name === "string" ? row.event_name : "";
    const day = row?.day;
    const count = Number(row?.event_count);
    if (!ALLOWED.has(name) || !validDay(day) || !Number.isSafeInteger(count) || count < 0) continue;
    byName[name] += count;
    byDay.set(day, (byDay.get(day) ?? 0) + count);
  }
  return {
    total_events: Object.values(byName).reduce((sum, count) => sum + count, 0),
    event_counts: ANONYMOUS_ACTIVITY_EVENT_NAMES.map(event_name => ({ event_name, count: byName[event_name] })),
    daily_counts: [...byDay].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

