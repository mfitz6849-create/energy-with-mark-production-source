CREATE TABLE IF NOT EXISTS anonymous_analytics_daily_counts (
  event_day TEXT NOT NULL CHECK (date(event_day) IS NOT NULL AND date(event_day) = event_day),
  event_name TEXT NOT NULL CHECK (event_name IN (
    'calculator_start', 'calculator_complete', 'assessment_selected', 'sunspot_selected',
    'contact_selected', 'detailed_calculator_selected', 'battery_comparison_selected',
    'detailed_calculator_start', 'detailed_calculator_complete', 'detailed_calculator_error',
    'calculator_error', 'calculator_pdf_download'
  )),
  event_count INTEGER NOT NULL CHECK (event_count BETWEEN 1 AND 10000),
  PRIMARY KEY (event_day, event_name)
);

CREATE TABLE IF NOT EXISTS anonymous_analytics_event_receipts (
  event_id TEXT PRIMARY KEY CHECK (length(event_id) = 36),
  event_name TEXT NOT NULL CHECK (event_name IN (
    'calculator_start', 'calculator_complete', 'assessment_selected', 'sunspot_selected',
    'contact_selected', 'detailed_calculator_selected', 'battery_comparison_selected',
    'detailed_calculator_start', 'detailed_calculator_complete', 'detailed_calculator_error',
    'calculator_error', 'calculator_pdf_download'
  )),
  event_day TEXT NOT NULL CHECK (date(event_day) IS NOT NULL AND date(event_day) = event_day),
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS anonymous_analytics_event_receipts_day_idx
  ON anonymous_analytics_event_receipts (event_day);

CREATE TRIGGER IF NOT EXISTS anonymous_analytics_daily_cap_before_insert
BEFORE INSERT ON anonymous_analytics_event_receipts
WHEN COALESCE((
  SELECT event_count FROM anonymous_analytics_daily_counts
  WHERE event_day = NEW.event_day AND event_name = NEW.event_name
), 0) >= 10000
BEGIN
  SELECT RAISE(IGNORE);
END;

CREATE TRIGGER IF NOT EXISTS anonymous_analytics_count_after_insert
AFTER INSERT ON anonymous_analytics_event_receipts
BEGIN
  INSERT INTO anonymous_analytics_daily_counts (event_day, event_name, event_count)
  VALUES (NEW.event_day, NEW.event_name, 1)
  ON CONFLICT (event_day, event_name) DO UPDATE SET
    event_count = MIN(anonymous_analytics_daily_counts.event_count + 1, 10000);
END;
