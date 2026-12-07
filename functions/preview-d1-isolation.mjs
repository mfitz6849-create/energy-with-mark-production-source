// Pages Preview D1 isolation; this module never writes to a database.
export const PREVIEW_DB_UUID = "8ba3fbec-45bf-4944-be51-ad9df301dd1d";
const ROOT_HOST = "energy-with-mark-business.pages.dev";
export function isProjectPreviewHost(hostname) {
  if (typeof hostname !== "string") return false;
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host.endsWith("." + ROOT_HOST) && host !== ROOT_HOST;
}

export async function isVerifiedPreviewDatabase(env) {
  if (!env || env.EWM_PREVIEW_DATABASE_ID !== PREVIEW_DB_UUID ||
      !env.DB || typeof env.DB.prepare !== "function") return false;
  try {
    const row = await env.DB.prepare(
      "SELECT value FROM ewm_preview_environment_identity WHERE key=? LIMIT 1"
    ).bind("database_id").first();
    return row?.value === PREVIEW_DB_UUID;
  } catch {
    return false;
  }
}
