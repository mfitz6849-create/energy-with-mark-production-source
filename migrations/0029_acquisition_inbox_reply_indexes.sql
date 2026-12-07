-- Bound scheduled Lark reply matching by the contact address and that
-- address's provider-confirmed sent deliveries. Both indexes are additive and
-- preserve the existing consent, suppression and event-linking rules.
CREATE INDEX IF NOT EXISTS acquisition_prospects_contact_email_lower_idx
ON acquisition_prospects(lower(contact_email));

CREATE INDEX IF NOT EXISTS acquisition_outreach_sent_prospect_idx
ON acquisition_outreach_deliveries(prospect_id, sent_at)
WHERE status='sent' AND sent_at IS NOT NULL;
