// Mail timestamps are evidence for proposal and assessment delivery.
// Provider implementations may return seconds, milliseconds or microseconds.
// Never reinterpret a missing or malformed timestamp as "time of sync".
export function parseLarkMessageTime(value, nowMs = Date.now()) {
  if (typeof value !== "string" || !/^(?:\d{10}|\d{13}|\d{16})$/.test(value)
      || !Number.isFinite(nowMs)) return null;
  let ms;
  try {
    const raw=BigInt(value);
    if (value.length===10) ms=Number(raw*1000n);
    else if(value.length===13) ms=Number(raw);
    else ms=Number(raw/1000n);
  } catch { return null; }
  const earliest=Date.UTC(2000,0,1);
  if (!Number.isSafeInteger(ms) || ms<earliest || ms>nowMs+5*60_000) return null;
  const date=new Date(ms);
  return Number.isNaN(date.getTime())?null:date.toISOString();
}
