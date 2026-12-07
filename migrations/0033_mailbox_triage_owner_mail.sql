-- Owner mailbox triage only; does not modify Lark messages or CRM consent/sending records.
CREATE TABLE IF NOT EXISTS lark_mail_triage (
 message_id TEXT PRIMARY KEY,
 priority TEXT NOT NULL CHECK(priority IN ('important','normal','other')),
 decided_by TEXT NOT NULL DEFAULT 'owner',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS lark_mail_triage_priority_idx ON lark_mail_triage(priority,updated_at DESC);
-- Exact-message, owner-confirmed manual business correspondence. Never part of outreach campaigns.
CREATE TABLE IF NOT EXISTS lark_manual_mail_attempts (
 request_id TEXT PRIMARY KEY,
 recipient_email TEXT NOT NULL,
 message_kind TEXT NOT NULL CHECK(message_kind IN ('business','reply')),
 source_message_id TEXT,
 subject TEXT NOT NULL,
 body_sha256 TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('drafting','draft_saved','sending','accepted_by_lark','uncertain')),
 provider_draft_id TEXT,
 provider_message_id TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS lark_manual_mail_sent_idx ON lark_manual_mail_attempts(created_at DESC,status);
