export const CONTENT_BATCH_SIZE = 10;
const platforms = new Set(["facebook", "instagram", "tiktok", "youtube"]);
const audiences = new Set(["residential", "business", "farm", "community", "existing_solar", "general"]);
const formats = new Set(["post", "reel", "story", "short", "video"]);
const allowedPaths = new Set(["/", "/calculator/", "/progress/", "/crm/"]);
const text = (value, min, max) => typeof value === "string" && value.trim().length >= min && value.trim().length <= max;

export function validateContentBatch(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Provide a content batch." };
  if (!text(input.batch_id, 8, 80) || !/^[a-z0-9][a-z0-9-]+$/i.test(input.batch_id)) return { ok: false, error: "Use a stable batch ID made of letters, numbers and hyphens." };
  if (!text(input.name, 3, 120) || !Array.isArray(input.items) || input.items.length !== CONTENT_BATCH_SIZE) return { ok: false, error: "A batch needs a name and exactly ten posts." };
  const ids = new Set();
  const items = [];
  for (const item of input.items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { ok: false, error: "Every batch item must be a post." };
    if (!text(item.id, 1, 50) || !/^[a-z0-9][a-z0-9-]*$/i.test(item.id) || ids.has(item.id)) return { ok: false, error: "Each post needs a unique simple ID." };
    ids.add(item.id);
    if (!platforms.has(item.platform) || !audiences.has(item.audience) || !formats.has(item.format)) return { ok: false, error: "Choose a supported platform, audience and format for each post." };
    if (!text(item.title, 3, 120) || !text(item.caption, 30, 2200) || !text(item.alt_text, 10, 500) || !text(item.source_note, 10, 600)) return { ok: false, error: "Each post needs a title, caption, image description and evidence note." };
    if (!text(item.call_to_action, 3, 100) || !allowedPaths.has(item.destination_path)) return { ok: false, error: "Use a supported Energy With Mark destination for the call to action." };
    if (/(\bguaranteed?\b|\bzero[- ]bill\b|\bfree solar\b|\bapproved grant\b|\bguaranteed savings\b)/i.test(item.caption)) return { ok: false, error: "Remove unverified savings, grant or free-installation claims." };
    if (/(\btestimonial\b|\bcustomer said\b|\bclient said\b)/i.test(item.caption) && !/owner-verified customer permission:/i.test(item.source_note)) return { ok: false, error: "Customer stories require a source note recording owner-verified permission." };
    const timestamp = Date.parse(item.publish_at);
    if (!Number.isFinite(timestamp) || timestamp < now + 10 * 60_000 || timestamp > now + 90 * 24 * 60 * 60_000) return { ok: false, error: "Choose a publishing time between ten minutes and ninety days from now." };
    const hashtags = Array.isArray(item.hashtags) ? item.hashtags : [];
    if (hashtags.length > 8 || hashtags.some(tag => !/^#[a-z0-9_]{1,30}$/i.test(tag))) return { ok: false, error: "Use up to eight simple hashtags." };
    items.push({ id: item.id, platform: item.platform, audience: item.audience, format: item.format, title: item.title.trim(), caption: item.caption.trim(), alt_text: item.alt_text.trim(), source_note: item.source_note.trim(), call_to_action: item.call_to_action.trim(), destination_path: item.destination_path, publish_at: new Date(timestamp).toISOString(), hashtags });
  }
  return { ok: true, value: { batch_id: input.batch_id, name: input.name.trim(), items } };
}

export function contentBatchCanonical(batch) {
  return JSON.stringify({ batch_id: batch.batch_id, name: batch.name, items: batch.items });
}

