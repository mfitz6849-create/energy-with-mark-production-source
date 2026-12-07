-- Owner-prepared OpenSolar proposals. Separate from legacy owner-attested Class A pre-contract events.
-- A PDF may be private R2 object (large) or small D1 BLOB; never exposed publicly.
CREATE TABLE IF NOT EXISTS proposal_presentations (
 id TEXT PRIMARY KEY,
 enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
 opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
 internal_project_ref TEXT NOT NULL,
 proposal_version TEXT NOT NULL,
 customer_proposal_url TEXT NOT NULL,
 internal_project_url TEXT,
 pdf_filename TEXT NOT NULL,
 pdf_sha256 TEXT NOT NULL CHECK(length(pdf_sha256)=64),
 pdf_size INTEGER NOT NULL CHECK(pdf_size BETWEEN 100 AND 8000000),
 pdf_r2_key TEXT,
 pdf_bytes BLOB,
 extracted_excerpt TEXT,
 email_subject TEXT,
 email_body TEXT,
 email_generation TEXT NOT NULL DEFAULT 'pending' CHECK(email_generation IN ('pending','ai_generated','safe_template','extraction_failed')),
 generation_notice TEXT,
 send_status TEXT NOT NULL DEFAULT 'not_sent' CHECK(send_status IN ('not_sent','sending','accepted_by_lark','uncertain')),
 owner_approved_at TEXT,
 provider_message_id TEXT,
 provider_draft_id TEXT,
 sent_at TEXT,
 accepted_at TEXT,
 acceptance_reference TEXT,
 accepted_option TEXT,
 class_a_status TEXT NOT NULL DEFAULT 'not_recorded' CHECK(class_a_status IN ('not_recorded','no_issue_reported','issue_reported')),
 class_a_note TEXT,
 class_a_recorded_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(enquiry_id,pdf_sha256,customer_proposal_url),
 CHECK((pdf_r2_key IS NOT NULL AND pdf_bytes IS NULL) OR (pdf_r2_key IS NULL AND pdf_bytes IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS proposal_presentations_enquiry_idx ON proposal_presentations(enquiry_id,created_at DESC);
CREATE INDEX IF NOT EXISTS proposal_presentations_status_idx ON proposal_presentations(send_status,created_at DESC);
