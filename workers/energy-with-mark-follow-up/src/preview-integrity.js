import { EXPECTED_PREVIEW_MIGRATIONS } from "../../../functions/preview-readiness-policy.mjs";
// Worker Preview integrity: no customer writes, sends or even health DB reads
// before the isolated Preview binding has a DB-local proof.
// All production deployments retain the existing behaviour.
const PREVIEW_DATABASE_ID = "8ba3fbec-45bf-4944-be51-ad9df301dd1d";
const PREVIEW_ENVIRONMENT = "isolated";

export function isIsolatedPreviewWorker(env) {
  return env?.EWM_WORKER_PREVIEW === PREVIEW_ENVIRONMENT;
}

export function isWorkerPreviewHost(hostname) {
  if (typeof hostname !== "string") return false;
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host.endsWith("-energy-with-mark-follow-up.energywithmark-admin.workers.dev");
}

export async function verifiedWorkerPreviewDatabase(env) {
  if (!isIsolatedPreviewWorker(env) || !env?.DB || typeof env.DB.prepare !== "function") return false;
  try {
    const row = await env.DB.prepare(
      "SELECT value FROM ewm_preview_environment_identity WHERE key=? LIMIT 1"
    ).bind("database_id").first();
    if (row?.value !== PREVIEW_DATABASE_ID) return false;
    const history = await env.DB.prepare("SELECT name FROM d1_migrations ORDER BY id").all();
    const applied = history?.results;
    if (!Array.isArray(applied) ||
      applied.length !== EXPECTED_PREVIEW_MIGRATIONS.length ||
      !applied.every((row, index) => row?.name === EXPECTED_PREVIEW_MIGRATIONS[index])) return false;
    // A matching migration ledger is not proof the required schema survived.
    const requiredTables = ["people", "opportunities", "enquiries", "activity_events", "owner_unavailability_blocks"];
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?,?,?,?)"
    ).bind(...requiredTables).all();
    if (!Array.isArray(tables?.results)) return false;
    const actual = new Set(tables.results.map(row => row?.name));
    if (requiredTables.some(name => !actual.has(name))) return false;
    const index = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='index' AND name=? LIMIT 1"
    ).bind("owner_unavailability_active_window_idx").first();
    return index?.name === "owner_unavailability_active_window_idx";
  } catch {
    return false;
  }
}
