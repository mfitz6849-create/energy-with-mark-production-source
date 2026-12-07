export const OWNER_CALENDAR_TIME_ZONE = "Australia/Melbourne";
const BUSINESS_STARTS = [[10, 0], [13, 0], [15, 0]] as const;
const SLOT_MINUTES = 45;
const DAY_MS = 24 * 60 * 60 * 1000;

type BusyInterval = { start: string; end: string };
export type ConsultationSlot = { slot_id: string; start: string; end: string; time_zone: string };

function zonedParts(instant: Date, timeZone: string) {
  const values = new Map(new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant).map(part => [part.type, part.value]));
  return {
    year: Number(values.get("year")), month: Number(values.get("month")), day: Number(values.get("day")),
    hour: Number(values.get("hour")), minute: Number(values.get("minute")), second: Number(values.get("second")),
  };
}

function localInstant(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): number {
  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = target;
  for (let attempt = 0; attempt < 3; attempt++) {
    const local = zonedParts(new Date(guess), timeZone);
    const represented = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    const adjustment = target - represented;
    guess += adjustment;
    if (adjustment === 0) break;
  }
  const verified = zonedParts(new Date(guess), timeZone);
  if (verified.year !== year || verified.month !== month || verified.day !== day || verified.hour !== hour || verified.minute !== minute) {
    throw new Error("consultation_local_time_invalid");
  }
  return guess;
}

function overlaps(start: number, end: number, busy: BusyInterval[]): boolean {
  return busy.some(interval => {
    const busyStart = Date.parse(interval.start);
    const busyEnd = Date.parse(interval.end);
    return Number.isFinite(busyStart) && Number.isFinite(busyEnd) && busyEnd > busyStart && start < busyEnd && end > busyStart;
  });
}

export function listConsultationSlots(now = Date.now(), busy: BusyInterval[] = [], maxSlots = 6): ConsultationSlot[] {
  const today = zonedParts(new Date(now), OWNER_CALENDAR_TIME_ZONE);
  const slots: ConsultationSlot[] = [];
  for (let dayOffset = 1; dayOffset <= 20 && slots.length < maxSlots; dayOffset++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + dayOffset));
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth() + 1;
    const date = day.getUTCDate();
    const weekday = day.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (const [hour, minute] of BUSINESS_STARTS) {
      const startMs = localInstant(year, month, date, hour, minute, OWNER_CALENDAR_TIME_ZONE);
      const endMs = startMs + SLOT_MINUTES * 60_000;
      if (startMs < now + 12 * 60 * 60_000 || overlaps(startMs, endMs, busy)) continue;
      const start = new Date(startMs).toISOString();
      const end = new Date(endMs).toISOString();
      slots.push({ slot_id: start, start, end, time_zone: OWNER_CALENDAR_TIME_ZONE });
      if (slots.length >= maxSlots) break;
    }
  }
  return slots;
}

export function validateConsultationSlot(value: unknown): ConsultationSlot | null {
  if (!value || typeof value !== "object") return null;
  const slot = value as Record<string, unknown>;
  if (typeof slot.slot_id !== "string" || typeof slot.start !== "string" || typeof slot.end !== "string" || slot.time_zone !== OWNER_CALENDAR_TIME_ZONE) return null;
  const start = Date.parse(slot.start);
  const end = Date.parse(slot.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start !== SLOT_MINUTES * 60_000 || slot.slot_id !== slot.start) return null;
  return { slot_id: slot.slot_id, start: new Date(start).toISOString(), end: new Date(end).toISOString(), time_zone: OWNER_CALENDAR_TIME_ZONE };
}

export function isCalendarWriteScope(scopes: string): boolean {
  return scopes.split(/\s+/).includes("https://www.googleapis.com/auth/calendar.events.owned");
}

