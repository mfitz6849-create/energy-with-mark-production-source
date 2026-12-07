-- One-click owner review decisions for unlinked Inbox messages. Existing mail is preserved.
CREATE TABLE IF NOT EXISTS lark_mail_review_decisions (message_id TEXT PRIMARY KEY REFERENCES lark_mail_messages(message_id),decision TEXT NOT NULL CHECK(decision IN ('not_required','reopened')),reason TEXT NOT NULL CHECK(reason IN ('test_or_unrelated','restored')),decided_at TEXT NOT NULL,decided_by TEXT NOT NULL DEFAULT 'owner');
CREATE INDEX IF NOT EXISTS lark_mail_review_state_idx ON lark_mail_review_decisions(decision,decided_at DESC);
