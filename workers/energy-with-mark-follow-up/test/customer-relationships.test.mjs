import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";

test("customer relationship migration backfills history and bootstraps future owner records", async () => {
  const migrationsDir = new URL("../../../migrations/", import.meta.url);
  const names = (await readdir(migrationsDir)).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  const migrationNumbers = names.map(name => Number(name.slice(0, 4)));
  assert.ok(migrationNumbers.length >= 24);
  assert.deepEqual(migrationNumbers, Array.from({ length: migrationNumbers.length }, (_, index) => index + 1));
  const relationshipIndex = names.indexOf("0024_customer_relationships.sql");
  assert.ok(relationshipIndex >= 0);
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of names.slice(0, relationshipIndex)) {
      db.exec(await readFile(new URL(name, migrationsDir), "utf8"));
    }
    db.prepare("INSERT INTO people (id,full_name,email) VALUES (?,?,?)").run("p1", "Example Customer", "p1@example.invalid");
    db.prepare("INSERT INTO people (id,full_name,email) VALUES (?,?,?)").run("p2", "Second Contact", "p2@example.invalid");
    db.prepare("INSERT INTO properties (id,person_id,property_type,suburb,state,postcode) VALUES (?,?,?,?,?,?)").run("site1", "p1", "business", "Goulburn", "NSW", "2580");
    db.prepare("INSERT INTO properties (id,person_id,property_type,suburb,state,postcode) VALUES (?,?,?,?,?,?)").run("site2", "p1", "business", "Yass", "NSW", "2582");
    db.prepare("INSERT INTO opportunities (id,person_id,interest) VALUES (?,?,?)").run("opp1", "p1", "Solar review");
    db.prepare("INSERT INTO opportunities (id,person_id,interest) VALUES (?,?,?)").run("opp2", "p1", "Battery review");
    db.exec(await readFile(new URL("0024_customer_relationships.sql", migrationsDir), "utf8"));

    const customerId = "customer:p1";
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM customer_contacts WHERE customer_id=?").get(customerId).n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM customer_properties WHERE customer_id=?").get(customerId).n, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM opportunities WHERE customer_id=?").get(customerId).n, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM opportunities WHERE id IN ('opp1','opp2')").get().n, 2);

    db.prepare("INSERT INTO people (id,full_name,email) VALUES (?,?,?)").run("p3", "New Contact", "p3@example.invalid");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM customer_contacts WHERE customer_id='customer:p3' AND person_id='p3' AND is_primary=1").get().n, 1);
    db.prepare("INSERT INTO customer_contacts (customer_id,person_id,role,is_primary,created_by) VALUES (?,?,?,?,?)").run(customerId, "p3", "site_contact", 0, "owner@example.invalid");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM customer_contacts WHERE customer_id=?").get(customerId).n, 2);
    db.prepare("INSERT INTO properties (id,person_id,property_type) VALUES (?,?,?)").run("site3", "p3", "home");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM customer_properties WHERE customer_id='customer:p3' AND property_id='site3'").get().n, 1);

    for (const name of names.slice(relationshipIndex + 1)) {
      if (name === "0031_campaign_approval_limits.sql") {
        // Production already has this owner-approved policy table outside the
        // original numbered schema. Supply an empty test fixture before the
        // migration so this test exercises preserving/copying its shape.
        db.exec(`CREATE TABLE IF NOT EXISTS ewm_campaign_autopilot (
          campaign_id TEXT PRIMARY KEY, sector TEXT NOT NULL, status TEXT NOT NULL,
          objective TEXT NOT NULL, cta_url TEXT NOT NULL, template_version TEXT NOT NULL,
          approved_sample_json TEXT NOT NULL, approved_by TEXT NOT NULL,
          approved_at TEXT NOT NULL, expires_at TEXT NOT NULL,
          max_new_drafts INTEGER NOT NULL, max_daily_drafts INTEGER NOT NULL,
          source_restriction TEXT NOT NULL DEFAULT 'public_business_source',
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
      }
      db.exec(await readFile(new URL(name, migrationsDir), "utf8"));
    }
  } finally { db.close(); }
});

test("owner relationship route preserves Access checks and performs no customer contact", async () => {
  const route = await readFile(new URL("../../../functions/api/crm/customer-relationships.ts", import.meta.url), "utf8");
  assert.match(route, /requireOwner/);
  assert.match(route, /isOwnerApplicationHost/);
  assert.match(route, /request\.headers\.get\("origin"\) !== new URL\(request\.url\)\.origin/);
  assert.match(route, /customer_relationship_events/);
  assert.match(route, /awaiting_owner_review/);
  assert.doesNotMatch(route, /MAIL_API|sendMessage|send_email|fetch\([^)]*mail/i);
});

