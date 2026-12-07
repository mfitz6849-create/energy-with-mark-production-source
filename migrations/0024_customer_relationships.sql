PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  customer_type TEXT NOT NULL DEFAULT 'unknown'
    CHECK (customer_type IN ('individual','household','business','farm','community','partner','unknown')),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 160),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customer_contacts (
  customer_id TEXT NOT NULL REFERENCES customers(id),
  person_id TEXT NOT NULL REFERENCES people(id),
  role TEXT NOT NULL DEFAULT 'primary_contact'
    CHECK (role IN ('primary_contact','decision_maker','site_contact','billing_contact','other')),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id, person_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS customer_contacts_one_primary_per_customer_idx
  ON customer_contacts(customer_id) WHERE is_primary = 1;
CREATE UNIQUE INDEX IF NOT EXISTS customer_contacts_one_primary_customer_per_person_idx
  ON customer_contacts(person_id) WHERE is_primary = 1;
CREATE INDEX IF NOT EXISTS customer_contacts_person_idx
  ON customer_contacts(person_id, customer_id);

CREATE TABLE IF NOT EXISTS customer_properties (
  customer_id TEXT NOT NULL REFERENCES customers(id),
  property_id TEXT NOT NULL REFERENCES properties(id),
  relationship TEXT NOT NULL DEFAULT 'service_location'
    CHECK (relationship IN ('service_location','owner','tenant','managed_site','other')),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id, property_id)
);

CREATE INDEX IF NOT EXISTS customer_properties_property_idx
  ON customer_properties(property_id, customer_id);
ALTER TABLE opportunities ADD COLUMN customer_id TEXT REFERENCES customers(id);

INSERT INTO customers (id, customer_type, display_name, created_at, updated_at)
SELECT 'customer:' || p.id, 'unknown', COALESCE(NULLIF(trim(p.full_name), ''), 'Unnamed contact'), p.created_at, p.created_at
FROM people p
WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = 'customer:' || p.id);

INSERT INTO customer_contacts (customer_id, person_id, role, is_primary, created_by, created_at)
SELECT 'customer:' || p.id, p.id, 'primary_contact', 1, 'migration:0024', p.created_at
FROM people p
WHERE NOT EXISTS (
  SELECT 1 FROM customer_contacts cc
  WHERE cc.customer_id = 'customer:' || p.id AND cc.person_id = p.id
);

INSERT INTO customer_properties (customer_id, property_id, relationship, is_primary, created_by, created_at)
SELECT 'customer:' || p.id, prop.id, 'service_location', 0, 'migration:0024', prop.created_at
FROM properties prop
JOIN people p ON p.id = prop.person_id
WHERE NOT EXISTS (
  SELECT 1 FROM customer_properties cp
  WHERE cp.customer_id = 'customer:' || p.id AND cp.property_id = prop.id
);

UPDATE opportunities
SET customer_id = 'customer:' || person_id
WHERE customer_id IS NULL
  AND EXISTS (SELECT 1 FROM customers c WHERE c.id = 'customer:' || opportunities.person_id);

CREATE INDEX IF NOT EXISTS opportunities_customer_created_idx
  ON opportunities(customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS customer_relationship_events (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  actor_email TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('customer_created','customer_updated','contact_linked','property_linked','repeat_opportunity_created')),
  subject_type TEXT NOT NULL CHECK (subject_type IN ('customer','person','property','opportunity')),
  subject_id TEXT NOT NULL,
  details_json TEXT NOT NULL CHECK (json_valid(details_json)),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS customer_relationship_events_customer_idx
  ON customer_relationship_events(customer_id, occurred_at DESC);

CREATE TRIGGER IF NOT EXISTS people_customer_bootstrap_after_insert
AFTER INSERT ON people
BEGIN
  INSERT OR IGNORE INTO customers (id, customer_type, display_name)
  VALUES ('customer:' || NEW.id, 'unknown', COALESCE(NULLIF(trim(NEW.full_name), ''), 'Unnamed contact'));
  INSERT OR IGNORE INTO customer_contacts (customer_id, person_id, role, is_primary, created_by)
  VALUES ('customer:' || NEW.id, NEW.id, 'primary_contact', 1, 'system:person-bootstrap');
END;

CREATE TRIGGER IF NOT EXISTS properties_customer_bootstrap_after_insert
AFTER INSERT ON properties
BEGIN
  INSERT OR IGNORE INTO customer_properties (customer_id, property_id, relationship, is_primary, created_by)
  SELECT 'customer:' || NEW.person_id, NEW.id, 'service_location', 0, 'system:property-bootstrap'
  WHERE EXISTS (SELECT 1 FROM customers WHERE id = 'customer:' || NEW.person_id);
END;

CREATE TRIGGER IF NOT EXISTS opportunities_customer_bootstrap_after_insert
AFTER INSERT ON opportunities
WHEN NEW.customer_id IS NULL
BEGIN
  UPDATE opportunities
  SET customer_id = 'customer:' || NEW.person_id
  WHERE id = NEW.id
    AND EXISTS (SELECT 1 FROM customers WHERE id = 'customer:' || NEW.person_id);
END;

