const MAX_DURATION_MS = 60 * 24 * 60 * 60 * 1000;
const ALLOWED_LABELS = new Set(["Private commitment", "Leave", "Other"]);

function instant(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function validateOwnerAvailabilityBlock(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Enter an availability block." };
  const id = typeof input.id === "string" ? input.id.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return { error: "Refresh and try saving the availability block again." };
  const start = instant(input.starts_at);
  const end = instant(input.ends_at);
  if (start === null || end === null || start < now - 5 * 60_000 || end <= now || end <= start || end - start > MAX_DURATION_MS) {
    return { error: "Choose a valid future start and end within a 60-day period." };
  }
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (!ALLOWED_LABELS.has(label)) return { error: "Choose a listed availability label." };
  return { id, starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString(), label };
}

export function isAvailabilityBlockId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
