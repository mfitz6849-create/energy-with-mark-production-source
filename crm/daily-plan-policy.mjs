const ZONE = "Australia/Melbourne";
const LOCAL = new Intl.DateTimeFormat("en-AU", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partsAt(value) {
  return Object.fromEntries(LOCAL.formatToParts(value).map(part => [part.type, part.value]));
}

export function melbourneLocalInstant(day, hour, minute) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(hour) || hour < 0 || hour > 23 ||
      !Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  const [year, month, date] = day.split("-").map(Number);
  const target = Date.UTC(year, month - 1, date, hour, minute);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const parts = partsAt(new Date(guess));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    guess += target - represented;
  }
  const resolved = partsAt(new Date(guess));
  if (resolved.year !== String(year).padStart(4, "0") || resolved.month !== String(month).padStart(2, "0") ||
      resolved.day !== String(date).padStart(2, "0") || resolved.hour !== String(hour).padStart(2, "0") ||
      resolved.minute !== String(minute).padStart(2, "0")) return null;
  return new Date(guess).toISOString();
}

function isMelbourneWeekday(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T12:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day &&
    ![0, 6].includes(date.getUTCDay());
}

function roundUpQuarterHour(value) {
  const interval = 15 * 60_000;
  return Math.ceil(value / interval) * interval;
}

function durationFor(priority) {
  return priority === "unplanned" ? 15 : 30;
}

export function buildDailyWorkPlan({ day, items = [], busy = [], now = new Date() }) {
  const startValue = melbourneLocalInstant(day, 8, 30);
  const endValue = melbourneLocalInstant(day, 16, 30);
  const lunchStartValue = melbourneLocalInstant(day, 12, 0);
  const lunchEndValue = melbourneLocalInstant(day, 12, 45);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!isMelbourneWeekday(day) || ![startValue, endValue, lunchStartValue, lunchEndValue].every(Boolean) || !Number.isFinite(nowMs) || !Array.isArray(items) || !Array.isArray(busy)) {
    return { blocks: [], unscheduled: [], error: "A valid Melbourne workday and Calendar availability are required." };
  }
  const startMs = Date.parse(startValue);
  const endMs = Date.parse(endValue);
  const lunchStartMs = Date.parse(lunchStartValue);
  const lunchEndMs = Date.parse(lunchEndValue);
  const busyIntervals = [];
  for (const interval of busy) {
    const busyStart = Date.parse(interval?.start ?? "");
    const busyEnd = Date.parse(interval?.end ?? "");
    if (!Number.isFinite(busyStart) || !Number.isFinite(busyEnd) || busyEnd <= busyStart) {
      return { blocks: [], unscheduled: [], error: "Calendar availability could not be safely planned." };
    }
    if (busyStart < endMs && busyEnd > startMs) busyIntervals.push([Math.max(busyStart, startMs), Math.min(busyEnd, endMs)]);
  }
  busyIntervals.sort((a, b) => a[0] - b[0]);
  const blocks = busyIntervals.map(([start, end]) => ({ type: "commitment", label: "Calendar commitment · details private", start: new Date(start).toISOString(), end: new Date(end).toISOString() }));
  blocks.push({ type: "lunch", label: "Protected lunch", start: lunchStartValue, end: lunchEndValue });
  let cursor = roundUpQuarterHour(Math.max(startMs, nowMs));
  const unscheduled = [];
  for (const item of items.slice(0, 8)) {
    if (!item?.id) continue;
    const durationMs = durationFor(item.priority) * 60_000;
    let placed = false;
    while (cursor + durationMs <= endMs) {
      const end = cursor + durationMs;
      if (cursor < lunchEndMs && end > lunchStartMs) {
        cursor = lunchEndMs;
        continue;
      }
      const overlap = busyIntervals.find(([busyStart, busyEnd]) => cursor < busyEnd && end > busyStart);
      if (overlap) {
        cursor = roundUpQuarterHour(overlap[1]);
        continue;
      }
      blocks.push({
        type: "task",
        id: item.id,
        opportunity_id: item.opportunity_id || null,
        label: `${item.name || "Customer"} · ${item.reference || "Open record"}`,
        action: item.action || "Review the customer record",
        reason: item.reason || "Owner work",
        priority: item.priority || "scheduled",
        start: new Date(cursor).toISOString(),
        end: new Date(end).toISOString(),
      });
      cursor = end;
      placed = true;
      break;
    }
    if (!placed) unscheduled.push({ id: item.id, label: `${item.name || "Customer"} · ${item.reference || "Open record"}`, action: item.action || "Review the customer record" });
  }
  blocks.sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || (a.type === "commitment" ? -1 : 1));
  return { day, time_zone: ZONE, work_start: startValue, work_end: endValue, blocks, unscheduled, basis: "Suggested plan only. Calendar commitments and a protected 45-minute lunch stay fixed; no customer action or event is changed." };
}
