// Read-only owner-facing labels: an active CRM campaign is not proof of delivery
// or a new sending permission. Keep legacy approvals and quotas unchanged.
function melbourneStamp(value) {
  if (!value || typeof value !== "string") return null;
  const iso = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)
    ? value.replace(" ", "T") + "Z" : value;
  const millis = Date.parse(iso);
  if (!Number.isFinite(millis)) return null;
  return new Date(millis).toLocaleString("en-AU", {
    timeZone: "Australia/Melbourne", day: "numeric", month: "short",
    year: "numeric", hour: "numeric", minute: "2-digit"
  }) + " Melbourne";
}
export function existingCampaignLabel(live) {
  if (!live?.verified) return "CRM status not verified";
  switch (live.campaign_status) {
    case "active": return "Active in CRM";
    case "paused": return "Paused in CRM";
    case "complete":
    case "completed":
    case "finished": return "Completed in CRM";
    default: return "CRM status not verified";
  }
}
export function existingCampaignEvidence(live) {
  if (!live?.verified) return "Live CRM status could not be checked. Existing sending authorisation is unchanged.";
  if (!live.accepted_history_checked) return "Lark acceptance history could not be checked; no delivery status is assumed.";
  if (!live.latest_provider_accepted_at) return "No Lark-accepted email found in this check; this does not change sending permissions.";
  const when = melbourneStamp(live.latest_provider_accepted_at);
  return "Latest Lark-accepted outreach: " + (when || "date not verified") +
    ". Provider acceptance does not confirm delivery to the recipient.";
}
export function existingCampaignSyncEvidence(live) {
  if (!live?.verified || !live.mailbox_sync_checked || !live.mailbox_last_synced_at) return null;
  const when = melbourneStamp(live.mailbox_last_synced_at);
  return when ? "Last mailbox sync: " + when +
    ". A sync alone does not prove that an earlier bounce was reprocessed." : null;
}
