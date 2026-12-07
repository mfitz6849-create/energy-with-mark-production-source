-- Add quality-only anonymous events without widening the legacy event CHECK constraint.
-- No identity, postcode, tariff, bill, calculator answer, or request payload is stored.
CREATE TABLE IF NOT EXISTS anonymous_calculator_quality_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL CHECK (event_name IN (
    'calculator_error',
    'calculator_pdf_download'
  )),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS anonymous_calculator_quality_events_time_idx
  ON anonymous_calculator_quality_events(occurred_at DESC);
