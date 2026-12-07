-- Index-only mitigation for D1 Workers Free daily row-read exhaustion.
-- Keep source evidence, campaign authority, suppression and send limits unchanged.
-- An unindexed second OR arm made the repeated existing-club lookup scan all
-- prospects despite the existing lower(contact_email) index (migration 0029).
CREATE INDEX IF NOT EXISTS acquisition_prospects_normalized_org_idx
 ON acquisition_prospects(lower(trim(organization_name)));

-- Campaign harm checks repeatedly scan many historical events.
CREATE INDEX IF NOT EXISTS acquisition_events_campaign_type_date_idx
 ON acquisition_events(campaign_id,event_type,occurred_at);

-- Bound contact delivery checks to a single prospect's attempts.
CREATE INDEX IF NOT EXISTS acquisition_deliveries_prospect_status_idx
 ON acquisition_outreach_deliveries(prospect_id,status);

-- Both arms of the historical Lark contact-history OR query need an index.
CREATE INDEX IF NOT EXISTS lark_mail_from_lower_idx
 ON lark_mail_messages(lower(from_email));
CREATE INDEX IF NOT EXISTS lark_mail_folder_idx
 ON lark_mail_messages(folder_id);
