CREATE TABLE IF NOT EXISTS anonymous_analytics_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL CHECK (event_name IN (
    'calculator_start',
    'calculator_complete',
    'assessment_selected',
    'sunspot_selected',
    'contact_selected'
  )),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS anonymous_analytics_events_time_idx
  ON anonymous_analytics_events(occurred_at DESC);

