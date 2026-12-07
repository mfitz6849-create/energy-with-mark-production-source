// Read-only evidence for the legacy General Business campaign's owner-facing status.
// Campaign activation and sender permissions are separate facts; this never sends,
// retries, grants approval or changes the live database.
export async function readExistingCampaignLiveStatus(db, campaignId) {
  const unavailable = reason => ({
    verified: false, campaign_status: null, reason,
    accepted_history_checked: false, latest_provider_accepted_at: null,
    mailbox_sync_checked: false, mailbox_last_synced_at: null
  });
  if (!db?.prepare || !campaignId) return unavailable("database_unavailable");
  let campaign;
  try {
    campaign = await db.prepare(
      "SELECT status,channel FROM acquisition_campaigns WHERE id=? LIMIT 1"
    ).bind(campaignId).first();
  } catch {
    return unavailable("campaign_status_read_failed");
  }
  if (!campaign || campaign.channel !== "email") {
    return unavailable("email_campaign_not_found");
  }

  let acceptedHistoryChecked = false, latestProviderAcceptedAt = null;
  try {
    const latest = await db.prepare(
      "SELECT sent_at FROM acquisition_outreach_deliveries " +
      "WHERE campaign_id=? AND provider='lark_mail' AND status='sent' " +
      "AND provider_message_id IS NOT NULL " +
      "ORDER BY sent_at DESC LIMIT 1"
    ).bind(campaignId).first();
    acceptedHistoryChecked = true;
    latestProviderAcceptedAt = latest?.sent_at || null;
  } catch {
    // A failed evidence query cannot be interpreted as zero accepted messages.
  }

  let mailboxSyncChecked = false, mailboxLastSyncedAt = null;
  try {
    const mailbox = await db.prepare(
      "SELECT last_synced_at FROM lark_mail_connection WHERE id=1 LIMIT 1"
    ).first();
    mailboxSyncChecked = true;
    mailboxLastSyncedAt = mailbox?.last_synced_at || null;
  } catch {
    // A mailbox sync timestamp cannot prove that an old notice was reprocessed.
  }
  return {
    verified: true,
    campaign_status: String(campaign.status || "").toLowerCase(),
    accepted_history_checked: acceptedHistoryChecked,
    latest_provider_accepted_at: latestProviderAcceptedAt,
    mailbox_sync_checked: mailboxSyncChecked,
    mailbox_last_synced_at: mailboxLastSyncedAt
  };
}
