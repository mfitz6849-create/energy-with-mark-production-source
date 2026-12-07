const approvedStatuses = new Set(["approved", "sent"]);

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value) && value.every(item => Number.isInteger(item) && item >= 0 && item <= 255)) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return null;
}

function safeNumber(value, max = 10_000_000) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= max ? value : null;
}

function safeRange(value, max = 10_000_000, allowNegative = false) {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [low, high] = value.map(item => safeNumber(item, max));
  return low !== null && high !== null && low <= high && (allowNegative || low >= 0) ? [low, high] : null;
}

function safeScenario(value, index) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value;
  const scenario = {
    label: typeof source.label === "string" ? source.label.slice(0, 100) : typeof source.name === "string" ? source.name.slice(0, 100) : `Option ${index + 1}`,
  };
  const size = safeNumber(source.size_kw, 250);
  const battery = safeNumber(source.battery_usable_kwh, 250);
  const savings = safeRange(source.annual_savings_range_aud);
  const cost = safeRange(source.installed_cost_range_aud);
  const payback = safeRange(source.simple_payback_years_range, 100);
  const tenYear = safeRange(source.ten_year_net_benefit_range_aud, 10_000_000, true);
  if (size !== null) scenario.size_kw = size;
  if (battery !== null) scenario.battery_usable_kwh = battery;
  if (savings) scenario.annual_savings_range_aud = savings;
  if (cost) scenario.installed_cost_range_aud = cost;
  if (payback) scenario.simple_payback_years_range = payback;
  if (tenYear) scenario.ten_year_net_benefit_range_aud = tenYear;
  return Object.keys(scenario).length > 1 ? scenario : null;
}

/**
 * Exposes only figures from an owner-approved assessment whose stored PDF and
 * returned manifest still match their recorded hashes. Unapproved drafts,
 * tampered files and malformed manifests fail closed.
 */
export async function readOwnerApprovedAssessmentFigures(report) {
  if (!report || !approvedStatuses.has(String(report.status))) return { status: "not_owner_approved", scenarios: [] };
  const bytes = toBytes(report.file_bytes);
  const sha = String(report.sha256 ?? "").toLowerCase();
  if (!bytes || bytes.length !== Number(report.byte_size) || !/^[a-f0-9]{64}$/.test(sha)) {
    return { status: "integrity_unavailable", scenarios: [] };
  }
  const actualSha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), item => item.toString(16).padStart(2, "0")).join("");
  if (actualSha !== sha) return { status: "integrity_failed", scenarios: [] };

  let manifest;
  try { manifest = JSON.parse(String(report.manifest_json ?? "")); }
  catch { return { status: "manifest_unavailable", scenarios: [] }; }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)
    || manifest.schema !== "ewm-chatgpt-assessment-manifest/v1"
    || manifest.handoff_id !== report.handoff_id
    || String(manifest.handoff_sha256 ?? "").toLowerCase() !== String(report.handoff_sha256 ?? "").toLowerCase()
    || String(manifest.report_sha256 ?? "").toLowerCase() !== sha) {
    return { status: "manifest_mismatch", scenarios: [] };
  }
  const scenarios = Array.isArray(manifest.scenarios) ? manifest.scenarios.slice(0, 8).map(safeScenario).filter(Boolean) : [];
  return {
    status: scenarios.length ? "owner_approved_verified" : "owner_approved_no_usable_figures",
    report_id: String(report.id ?? "").slice(0, 64),
    report_sha256: sha,
    approved_at: String(report.updated_at ?? "").slice(0, 40) || null,
    scenarios,
    note: "Figures are taken from this exact owner-approved assessment PDF and matching manifest. Reconfirm their relevance and date before discussion; this does not verify installer design, current incentives or present-day pricing.",
  };
}
