import { requireOwner, type Env } from "../../_auth";
import { exactSentFolderMatch } from "../../business-overview-email-evidence.mjs";

const PAGE_HOST = "energy-with-mark-business.pages.dev";
const json = (data: unknown, status = 200) => Response.json(data, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

function ownerHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "energywithmark.com.au" ||
    host === PAGE_HOST ||
    host.endsWith("." + PAGE_HOST);
}

function count(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function cleanTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!ownerHost(new URL(request.url).hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }

  const observedAt = new Date();
  const periodStart = new Date(observedAt.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  try {
    const [enquiryResult, linkedSentRows, replyResult, opportunityResult, mailboxResult, messageFreshness,
      acquisitionAcceptedResult, acquisitionSentRowsResult] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total, MAX(created_at) AS latest_at FROM enquiries WHERE created_at >= ?").bind(periodStart).first<{ total: number; latest_at: string | null }>(),
      env.DB.prepare("SELECT message_id, synced_at FROM lark_mail_messages WHERE folder_id='SENT' AND (person_id IS NOT NULL OR enquiry_id IS NOT NULL) AND received_at >= ?").bind(periodStart).all<{ message_id: string; synced_at: string | null }>(),
      env.DB.prepare("SELECT COUNT(*) AS total, MAX(synced_at) AS latest_at FROM lark_mail_messages WHERE folder_id='INBOX' AND enquiry_id IS NOT NULL AND received_at >= ?").bind(periodStart).first<{ total: number; latest_at: string | null }>(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM opportunities WHERE lower(stage) NOT IN ('closed','closed_not_proceeding','declined','complete')").first<{ total: number }>(),
      env.DB.prepare("SELECT status, last_synced_at FROM lark_mail_connection WHERE id=1 LIMIT 1").first<{ status: string; last_synced_at: string | null }>(),
      env.DB.prepare("SELECT MAX(synced_at) AS latest_at FROM lark_mail_messages").first<{ latest_at: string | null }>(),
      env.DB.prepare("SELECT COUNT(*) AS total, MAX(sent_at) AS latest_at FROM acquisition_outreach_deliveries WHERE provider='lark_mail' AND status='sent' AND sent_at >= ?").bind(periodStart).first<{ total: number; latest_at: string | null }>(),
      env.DB.prepare(`SELECT d.provider_message_id, m.message_id, m.folder_id,
        draft.subject AS expected_subject, m.subject AS sent_subject, prospect.contact_email,
        m.to_json, m.synced_at
        FROM acquisition_outreach_deliveries d
        JOIN acquisition_outreach_drafts draft ON draft.id=d.draft_id
        JOIN acquisition_prospects prospect ON prospect.id=d.prospect_id
        LEFT JOIN lark_mail_messages m ON m.message_id=d.provider_message_id AND m.folder_id='SENT'
        WHERE d.provider='lark_mail' AND d.status='sent' AND d.sent_at >= ?`).bind(periodStart).all<any>(),
    ]);
    const acquisitionSentRows = acquisitionSentRowsResult.results ?? [];
    const exactAcquisitionRows = acquisitionSentRows.filter(exactSentFolderMatch);
    const sentMessageIds = new Set<string>();
    let sentLatestSyncAt: string | null = null;
    const includeSentRow = (messageId: unknown, syncedAt: unknown) => {
      if (typeof messageId !== "string" || !messageId) return;
      sentMessageIds.add(messageId);
      if (typeof syncedAt === "string" && Number.isFinite(Date.parse(syncedAt)) &&
          (!sentLatestSyncAt || Date.parse(syncedAt) > Date.parse(sentLatestSyncAt))) {
        sentLatestSyncAt = new Date(syncedAt).toISOString();
      }
    };
    for (const row of linkedSentRows.results ?? []) includeSentRow(row.message_id, row.synced_at);
    const exactAcquisitionIds = new Set<string>();
    for (const row of exactAcquisitionRows) {
      if (typeof row.message_id === "string") exactAcquisitionIds.add(row.message_id);
      includeSentRow(row.message_id, row.synced_at);
    }
    const acceptedCount = count(acquisitionAcceptedResult?.total);
    const exactAcquisitionCount = exactAcquisitionIds.size;

    const mailboxStatus = ["connected", "reauthorization_required", "error"].includes(String(mailboxResult?.status))
      ? String(mailboxResult?.status)
      : "not_connected";
    return json({
      period: { days: 30, start: periodStart, observed_at: observedAt.toISOString() },
      metrics: {
        new_enquiries_recorded: count(enquiryResult?.total),
        messages_in_synced_sent_folder: sentMessageIds.size,
        provider_accepted: acceptedCount,
        sent_folder_confirmed: exactAcquisitionCount,
        accepted_not_in_sent_folder: Math.max(0, acceptedCount - exactAcquisitionCount),
        crm_linked_inbox_replies: count(replyResult?.total),
        open_opportunities: count(opportunityResult?.total),
      },
      sources: {
        new_enquiries_latest_at: cleanTimestamp(enquiryResult?.latest_at),
        sent_folder_latest_sync_at: cleanTimestamp(sentLatestSyncAt),
        acquisition_provider_accepted_latest_at: cleanTimestamp(acquisitionAcceptedResult?.latest_at),
        inbox_latest_sync_at: cleanTimestamp(replyResult?.latest_at),
        mailbox_status: mailboxStatus,
        mailbox_last_synced_at: cleanTimestamp(mailboxResult?.last_synced_at),
        mail_records_latest_sync_at: cleanTimestamp(messageFreshness?.latest_at),
      },
      interpretation: {
        new_enquiries: "Enquiries recorded in the CRM during the selected period; source and campaign attribution are not recorded here.",
        sent_folder: "A CRM-linked contact or exact campaign-delivery entry in the provider's Sent folder; this is not a delivery, open, or read receipt.",
        provider_accepted: "Lark accepted an acquisition send request. This is not proof the recipient received or read the message.",
        sent_folder_confirmed: "Exact provider message ID, subject and recipient match in the synced Sent folder; this is not a delivery or read receipt.",
        accepted_not_in_sent_folder: "Lark accepted the acquisition send request, but its exact Sent-folder record is not yet matched.",
        inbox: "A CRM-linked Inbox message; the count is messages, not unique customers or campaign conversions.",
        campaign_comparison: "Not measured: campaign, audience, channel, eligible-prospect denominator, bounce, block, and unsubscribe events are not currently recorded together.",
        sales_outcomes: "Consultation bookings, bill-based assessment requests, formal proposals, won revenue, and commission are not yet reconciled in this dashboard.",
      },
    });
  } catch (error) {
    console.error("Owner growth metrics failed", error instanceof Error ? error.name : "database_error");
    return json({ error: "Growth metrics are temporarily unavailable." }, 503);
  }
};
