CREATE TABLE IF NOT EXISTS anonymous_detailed_calculator_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL CHECK (event_name IN (
    'detailed_calculator_start',
    'detailed_calculator_complete',
    'detailed_calculator_error'
  )),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS anonymous_detailed_calculator_events_time_idx
  ON anonymous_detailed_calculator_events(occurred_at DESC);
