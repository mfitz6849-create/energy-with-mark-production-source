const MELBOURNE = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Melbourne",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function melbourneParts(value) {
  return Object.fromEntries(MELBOURNE.formatToParts(value).map(part => [part.type, part.value]));
}

export function isCalendarSlotWithinOwnerHours(start, end) {
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return false;
  const startParts = melbourneParts(new Date(startMs));
  const endParts = melbourneParts(new Date(endMs));
  const localStart = Number(startParts.hour) * 60 + Number(startParts.minute);
  const localEnd = Number(endParts.hour) * 60 + Number(endParts.minute);
  const lunchStart = 12 * 60;
  const lunchEnd = lunchStart + 45;
  return !["Sat", "Sun"].includes(startParts.weekday) &&
    localStart >= 8 * 60 + 30 && localEnd <= 16 * 60 + 30 &&
    localStart % 15 === 0 && (localEnd - localStart) > 0 &&
    !(localStart < lunchEnd && localEnd > lunchStart);
}

export function suggestCalendarSlots({ busy, start, end, now = new Date(), durationMinutes = 30, limit = 6 }) {
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (![startMs, endMs, nowMs].every(Number.isFinite) || startMs >= endMs || endMs <= nowMs) return [];
  if (![15, 30, 45, 60].includes(durationMinutes) || !Array.isArray(busy) || !Number.isInteger(limit) || limit < 1 || limit > 12) return [];

  const intervals = [];
  for (const item of busy) {
    const busyStart = Date.parse(item?.start ?? "");
    const busyEnd = Date.parse(item?.end ?? "");
    if (!Number.isFinite(busyStart) || !Number.isFinite(busyEnd) || busyEnd <= busyStart) return [];
    intervals.push([busyStart, busyEnd]);
  }

  const stepMs = 15 * 60 * 1000;
  let cursor = Math.max(startMs, nowMs);
  cursor = Math.ceil(cursor / stepMs) * stepMs;
  const durationMs = durationMinutes * 60 * 1000;
  const slots = [];
  while (cursor + durationMs <= endMs && slots.length < limit) {
    const slotEnd = cursor + durationMs;
    if (!isCalendarSlotWithinOwnerHours(new Date(cursor).toISOString(), new Date(slotEnd).toISOString())) { cursor += stepMs; continue; }
    if (intervals.some(([busyStart, busyEnd]) => cursor < busyEnd && slotEnd > busyStart)) { cursor += stepMs; continue; }
    slots.push({ start: new Date(cursor).toISOString(), end: new Date(slotEnd).toISOString() });
    cursor += durationMs;
  }
  return slots;
}

