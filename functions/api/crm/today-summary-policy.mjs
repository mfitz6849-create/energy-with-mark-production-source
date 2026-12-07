const MELBOURNE = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function localMidnightUtc(year, month, day) {
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(MELBOURNE.formatToParts(new Date(guess)).map(part => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    const next = guess + target - represented;
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}

export function melbourneDayBounds(now) {
  const p = Object.fromEntries(MELBOURNE.formatToParts(now).map(part => [part.type, part.value]));
  const start = localMidnightUtc(Number(p.year), Number(p.month), Number(p.day));
  const end = localMidnightUtc(Number(p.year), Number(p.month), Number(p.day) + 1);
  return { start: start.toISOString(), end: end.toISOString(), day: `${p.year}-${p.month}-${p.day}` };
}

export function melbourneNextDayBounds(now) {
  const p = Object.fromEntries(MELBOURNE.formatToParts(now).map(part => [part.type, part.value]));
  const tomorrow = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + 1));
  const following = new Date(Date.UTC(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth(), tomorrow.getUTCDate() + 1));
  const start = localMidnightUtc(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate());
  const end = localMidnightUtc(following.getUTCFullYear(), following.getUTCMonth() + 1, following.getUTCDate());
  const day = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, "0")}-${String(tomorrow.getUTCDate()).padStart(2, "0")}`;
  return { start: start.toISOString(), end: end.toISOString(), day };
}
