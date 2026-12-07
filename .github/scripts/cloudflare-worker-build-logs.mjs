import process from "node:process";

const accountId = "18cbe0c34116be33f23d7035671333b7";
const token = process.env.CLOUDFLARE_WORKERS_CI_READ_TOKEN;
const buildId = process.argv[2] ?? "";

const redact = value => value
  .replace(/\bBearer\s+[^\s"\x27`]+/gi, "Bearer [REDACTED]")
  .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[JWT REDACTED]")
  .replace(/([?&](?:token|access_token|key|sig|signature|code|secret)=)[^&\s]+/gi, "$1[REDACTED]")
  .replace(/\b(api[_-]?key|token|secret|password)\b(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL]")
  .replace(/\b(?:\+?61|0)[2-478](?:[ -]?\d){8}\b/g, "[PHONE]")
  .replace(/[\u001b\u009b][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d\/#&.:=?%@~_]*)?\u0007)|(?:\d{1,4}(?:;\d{0,4})*[-~])))/g, "");

function fail(message) {
  console.error(redact(String(message)));
  process.exitCode = 1;
}

if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(buildId)) {
  fail("Provide a Cloudflare Workers build UUID as the first argument.");
} else if (!token) {
  fail("Missing CLOUDFLARE_WORKERS_CI_READ_TOKEN. Add the least-privilege secret to GitHub Actions.");
} else {
  try {
    let cursor = "";
    const seenCursors = new Set();
    let pages = 0;
    do {
      if (++pages > 100) throw new Error("Log pagination exceeded 100 pages; stop and inspect the build in Cloudflare.");
      const url = new URL(`https://api.cloudflare.com/client/v4/accounts/${accountId}/builds/builds/${buildId}/logs`);
      if (cursor) url.searchParams.set("cursor", cursor);
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
      if (!response.ok) throw new Error(`Cloudflare API returned HTTP ${response.status}. Confirm the token has Workers CI Read for this account.`);
      const payload = await response.json();
      if (!payload?.success || !payload?.result) {
        const details = (payload?.errors ?? []).map(item => item?.message ?? "Unknown API error").join("; ");
        throw new Error(`Cloudflare API rejected the log request${details ? `: ${details}` : ""}`);
      }
      for (const entry of payload.result.lines ?? []) {
        const parts = Array.isArray(entry) ? entry : [entry];
        const timestamp = typeof parts[0] === "number" ? new Date(parts[0] * 1000).toISOString() : "";
        const message = parts.slice(typeof parts[0] === "number" ? 1 : 0).map(String).join(" ");
        console.log(redact(`${timestamp ? `${timestamp} ` : ""}${message}`));
      }
      cursor = payload.result.cursor ?? "";
      if (cursor && seenCursors.has(cursor)) throw new Error("Cloudflare returned a repeated log cursor; pagination stopped safely.");
      if (cursor) seenCursors.add(cursor);
    } while (cursor);
  } catch (error) {
    fail(error?.message ?? "Cloudflare log retrieval failed.");
  }
}
