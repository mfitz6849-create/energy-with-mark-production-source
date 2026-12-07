PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS acquisition_campaigns (
 id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 120),
 audience TEXT NOT NULL CHECK(length(trim(audience)) BETWEEN 2 AND 240),
 channel TEXT NOT NULL CHECK(channel IN ('email','partner','referral','organic')),
 objective TEXT NOT NULL CHECK(length(trim(objective)) BETWEEN 2 AND 500), cta_url TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','complete')),
 created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS acquisition_prospects (
 id TEXT PRIMARY KEY, organization_name TEXT NOT NULL CHECK(length(trim(organization_name)) BETWEEN 2 AND 160),
 contact_name TEXT, contact_email TEXT, contact_role TEXT, website_url TEXT,
 sector TEXT NOT NULL CHECK(sector IN ('home','existing_solar','business','industrial','farm','club','community','partner')),
 state TEXT CHECK(state IS NULL OR state IN ('ACT','NSW','NT','QLD','SA','TAS','VIC','WA')),
 postcode TEXT CHECK(postcode IS NULL OR (length(postcode)=4 AND postcode NOT GLOB '*[^0-9]*')),
 source_type TEXT NOT NULL CHECK(source_type IN ('public_business_source','inbound_referral','partner_invitation','customer_reengagement','website','event')),
 source_url TEXT NOT NULL, source_checked_at TEXT NOT NULL, verified_facts TEXT NOT NULL CHECK(length(trim(verified_facts)) BETWEEN 1 AND 1200),
 hypotheses TEXT NOT NULL DEFAULT '' CHECK(length(hypotheses)<=1200),
 contact_basis TEXT NOT NULL DEFAULT 'none' CHECK(contact_basis IN ('none','explicit_opt_in','requested_follow_up','partner_invitation','verified_business_relevance')),
 contact_evidence TEXT NOT NULL DEFAULT '', contact_basis_checked_at TEXT,
 crm_person_id TEXT REFERENCES people(id), crm_opportunity_id TEXT REFERENCES opportunities(id),
 campaign_id TEXT REFERENCES acquisition_campaigns(id),
 status TEXT NOT NULL DEFAULT 'researched' CHECK(status IN ('researched','qualified','needs_permission','draft_ready','converted','disqualified')),
 contact_suppressed INTEGER NOT NULL DEFAULT 0 CHECK(contact_suppressed IN (0,1)),
 qualification_score INTEGER NOT NULL DEFAULT 0 CHECK(qualification_score BETWEEN 0 AND 100),
 idempotency_key TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS acquisition_prospects_email_unique ON acquisition_prospects(lower(contact_email)) WHERE contact_email IS NOT NULL AND contact_email<>'';
CREATE INDEX IF NOT EXISTS acquisition_prospects_review_idx ON acquisition_prospects(status,state,sector,created_at DESC);
CREATE INDEX IF NOT EXISTS acquisition_prospects_crm_person_idx ON acquisition_prospects(crm_person_id);
CREATE TABLE IF NOT EXISTS acquisition_outreach_drafts (
 id TEXT PRIMARY KEY, prospect_id TEXT NOT NULL REFERENCES acquisition_prospects(id),
 campaign_id TEXT NOT NULL REFERENCES acquisition_campaigns(id), channel TEXT NOT NULL CHECK(channel='email'),
 subject TEXT NOT NULL CHECK(length(trim(subject)) BETWEEN 1 AND 180), body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 8000),
 eligibility_snapshot_json TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'review_ready' CHECK(status IN ('held','review_ready','cancelled')),
 body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64), idempotency_key TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS acquisition_drafts_prospect_idx ON acquisition_outreach_drafts(prospect_id,created_at DESC);
CREATE TABLE IF NOT EXISTS acquisition_events (
 id TEXT PRIMARY KEY, prospect_id TEXT REFERENCES acquisition_prospects(id), campaign_id TEXT REFERENCES acquisition_campaigns(id),
 crm_person_id TEXT REFERENCES people(id),
 event_type TEXT NOT NULL CHECK(event_type IN ('research_logged','qualified','permission_reviewed','draft_prepared','reply_received','declined','unsubscribed','consultation_booked','assessment_requested','proposal_issued','customer_won','bounce','provider_blocked','partner_introduction','message_sent','delivery_confirmed')),
 source_reference TEXT NOT NULL DEFAULT '', details_json TEXT NOT NULL DEFAULT '{}', idempotency_key TEXT NOT NULL UNIQUE,
 created_by TEXT NOT NULL, occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS acquisition_events_campaign_idx ON acquisition_events(campaign_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS acquisition_events_person_idx ON acquisition_events(crm_person_id,occurred_at DESC);
CREATE TABLE IF NOT EXISTS acquisition_unsubscribe_tokens (
 token_sha256 TEXT PRIMARY KEY CHECK(length(token_sha256)=64), prospect_id TEXT NOT NULL REFERENCES acquisition_prospects(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, used_at TEXT
);
