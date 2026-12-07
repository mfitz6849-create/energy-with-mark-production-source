export const OWNER_CALENDAR_TIME_ZONE = "Australia/Melbourne";

function dateParts(value) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: OWNER_CALENDAR_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value).map(part => [part.type, part.value]));
}

function localMidnightToUtc(year, month, day) {
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
      timeZone: OWNER_CALENDAR_TIME_ZONE,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(guess)).map(part => [part.type, part.value]));
    const observed = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    const correction = target - observed;
    guess += correction;
    if (correction === 0) break;
  }
  return new Date(guess);
}

export function melbourneTodayRange(now = new Date()) {
  const today = dateParts(now);
  const next = new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) + 1));
  return {
    start: localMidnightToUtc(Number(today.year), Number(today.month), Number(today.day)).toISOString(),
    end: localMidnightToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()).toISOString(),
    date: `${today.year}-${today.month}-${today.day}`,
  };
}

function isoDate(value) {
  if (typeof value !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Expose schedule boundaries only; never return titles, guests, descriptions, or locations. */
export function summarizeCalendarEvents(events) {
  if (!Array.isArray(events)) return [];
  return events.flatMap(event => {
    if (!event || event.status === "cancelled" || event.status === "tentative") return [];
    const start = isoDate(event.start?.dateTime ?? event.start?.date);
    const end = isoDate(event.end?.dateTime ?? event.end?.date);
    if (!start || !end || Date.parse(end) <= Date.parse(start)) return [];
    const category = event.eventType === "outOfOffice"
      ? "owner_absence"
      : /^Energy With Mark consultation — /i.test(String(event.summary || ""))
        ? "confirmed_consultation"
        : "fixed_commitment";
    return [{ start, end, category, all_day: typeof event.start?.date === "string" }];
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

