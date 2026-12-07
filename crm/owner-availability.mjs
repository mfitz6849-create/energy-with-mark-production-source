import { melbourneLocalInstant } from "./daily-plan-policy.mjs";

const form = document.querySelector("#owner-availability-form");
const list = document.querySelector("#owner-availability-list");
const status = document.querySelector("#owner-availability-status");
const url = "/api/crm/owner-availability";
const fmt = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Melbourne", dateStyle: "medium", timeStyle: "short",
});

function show(message, bad = false) {
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("error", bad);
}
function toMelbourneUtc(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  return match ? melbourneLocalInstant(match[1], Number(match[2]), Number(match[3])) : null;
}
async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin", cache: "no-store",
    ...options,
    headers: { accept: "application/json", ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Owner availability could not be confirmed.");
  return payload;
}
async function reload() {
  if (!list) return;
  try {
    const payload = await request(url);
    list.replaceChildren();
    const blocks = Array.isArray(payload.blocks) ? payload.blocks : [];
    for (const block of blocks) {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = String(block.label) + " · " + fmt.format(new Date(block.starts_at)) + " to " + fmt.format(new Date(block.ends_at)) + " Melbourne time";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          await request(url + "?" + new URLSearchParams({ id: String(block.id) }), { method: "DELETE" });
          show("Unavailable time removed.");
          await reload();
        } catch (error) {
          show(error instanceof Error ? error.message : "Could not remove the unavailable period.", true);
          remove.disabled = false;
        }
      });
      row.append(label, remove);
      list.append(row);
    }
    if (!blocks.length) {
      const empty = document.createElement("li");
      empty.textContent = "No upcoming unavailable periods.";
      list.append(empty);
    }
    if (!status?.classList.contains("error")) show("Upcoming unavailable periods loaded.");
  } catch (error) {
    show(error instanceof Error ? error.message : "Unable to load saved availability.", true);
  }
}
form?.addEventListener("submit", async event => {
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  const starts_at = toMelbourneUtc(String(values.get("starts_at") || ""));
  const ends_at = toMelbourneUtc(String(values.get("ends_at") || ""));
  if (!starts_at || !ends_at) return show("Enter valid start and end times in Melbourne time.", true);
  button.disabled = true;
  show("Saving unavailable period…");
  try {
    await request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: crypto.randomUUID(), starts_at, ends_at, label: String(values.get("label") || "") }),
    });
    form.reset();
    show("Unavailable time saved. It will be excluded from future suggested appointments.");
    await reload();
  } catch (error) {
    show(error instanceof Error ? error.message : "Unable to save this period.", true);
  } finally {
    button.disabled = false;
  }
});
if (form && list && status) void reload();
