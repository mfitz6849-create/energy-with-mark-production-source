/**
 * Connect verified Lark Inbox replies to acquisition prospects. Never sends
 * email, infers consent or modifies an unrelated enquiry.
 */
const address = value => String(value || '').trim().toLowerCase();

export function marketingReplyIntent(value, preclassified = 'none') {
  if (preclassified === 'do_not_contact') return 'do_not_contact';
  if (preclassified === 'marketing_unsubscribe') return 'unsubscribed';
  const current = String(value || '').split(/\r?\n\s*(?:On .{1,240}\bwrote:|[-_]{2,}\s*Original Message\s*[-_]{2,}|From:\s+[^\n]+|>)/i)[0]
    .replace(/\s+/g, ' ').trim().slice(0, 650);
  if (/^(?:unsubscribe|opt[ -]?out|remove me|stop emailing me|stop sending me emails)[.\s!]*$/i.test(current) ||
      /\b(?:unsubscribe me|please unsubscribe|remove me from (?:your )?(?:email|mailing|marketing) list|stop (?:sending|emailing) me (?:marketing|promotional|commercial) (?:emails?|messages?))\b/i.test(current)) return 'unsubscribed';
  if (/^(?:no thanks|not interested|please don't contact me|do not contact me)[.!\s]*$/i.test(current)) return 'declined';
  return 'reply_received';
}

export async function processAcquisitionInboxMessage(env, message, receivedAt, body, preclassified = 'none') {
  const from = address(message?.head_from?.mail_address);
  const messageId = String(message?.message_id || '').trim();
  if (!env?.DB || !messageId || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from)) return { matched: 0, new_events: 0 };
  // Match one prospect row per saved source record and use indexed lookups for
  // both contact email and confirmed delivery evidence. This avoids a full
  // prospect scan and GROUP BY spill on every scheduled Inbox sync.
  const result = await env.DB.prepare(`SELECT p.id, p.crm_person_id,
    (SELECT MAX(d.sent_at) FROM acquisition_outreach_deliveries d
      WHERE d.prospect_id=p.id AND d.status='sent' AND d.sent_at IS NOT NULL) AS latest_sent_at
    FROM acquisition_prospects p
    WHERE lower(p.contact_email)=? LIMIT 10`).bind(from).all();
  const rows = result.results || [];
  if (!rows.length) return { matched: 0, new_events: 0 };
  const intent = marketingReplyIntent(body, preclassified);
  const optOut = intent === 'unsubscribed' || intent === 'do_not_contact';
  const receivedMs = Date.parse(receivedAt || '');
  let created = 0;
  for (const p of rows) {
    const sentMs = Date.parse(p.latest_sent_at || '');
    const respondedToCampaign = Number.isFinite(sentMs) && Number.isFinite(receivedMs) && receivedMs >= sentMs - 300000;
    // A known address's unsubscribe is honoured without needing prior
    // provider delivery; ordinary replies require a verified campaign send.
    if (!optOut && !respondedToCampaign) continue;
    const key = 'lark-prospect-inbound:' + p.id + ':' + messageId;
    const details = JSON.stringify({provider: 'lark_mail', provider_message_id: messageId,
      category: intent, sender: from, snippet: String(body || '').slice(0, 500),
      linked_to_confirmed_outreach: respondedToCampaign});
    const event = await env.DB.prepare(`INSERT OR IGNORE INTO acquisition_events
      (id,prospect_id,crm_person_id,event_type,evidence_class,source_reference,details_json,idempotency_key,created_by,occurred_at)
      VALUES (?,?,?,?, 'provider_confirmed',?,?,?,?,?)`)
      .bind(crypto.randomUUID(),p.id,p.crm_person_id || null,intent === 'do_not_contact' ? 'unsubscribed' : intent,
        messageId,details,key,'scheduled-lark-inbox',receivedAt).run();
    if (Number(event.meta?.changes || 0) === 1) created++;
    await env.DB.prepare(`UPDATE acquisition_outreach_drafts SET status='held'
      WHERE prospect_id=? AND follow_up_number>0 AND status='review_ready'`).bind(p.id).run();
    if (optOut) {
      await env.DB.prepare(`UPDATE acquisition_prospects SET contact_suppressed=1,
        status='disqualified',updated_at=CURRENT_TIMESTAMP WHERE lower(contact_email)=?`).bind(from).run();
      if (intent === 'do_not_contact') {
        await env.DB.prepare(`UPDATE people SET do_not_contact=1 WHERE lower(email)=?`).bind(from).run();
      } else {
        await env.DB.prepare(`UPDATE enquiries SET marketing_consent=0,
          marketing_consent_recorded_at=? WHERE lower(email)=?`).bind(receivedAt,from).run();
      }
    }
  }
  return { matched: rows.length, new_events: created };
}
