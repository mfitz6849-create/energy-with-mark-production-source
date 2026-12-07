import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

test("numbered D1 migrations form one unique contiguous sequence", async () => {
  const files = await readdir(new URL("../../../migrations/", import.meta.url));
  const migrations = files.filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
  assert.ok(migrations.length >= 29, "Expected the 29 approved migrations and any later numbered additions");
  const versions = migrations.map((name) => Number(name.slice(0, 4)));
  assert.deepEqual(versions, Array.from({ length: migrations.length }, (_, index) => index + 1));
  assert.equal(new Set(versions).size, versions.length);
  assert.ok(migrations.includes("0021_social_content_batches.sql"));
  assert.ok(migrations.includes("0022_anonymous_analytics_aggregate.sql"));
  assert.ok(migrations.includes("0023_social_content_workspace.sql"));
  assert.ok(migrations.includes("0024_customer_relationships.sql"));
  assert.ok(migrations.includes("0025_bill_document_heic.sql"));
  assert.ok(migrations.includes("0026_owner_unavailability_blocks.sql"));
  assert.ok(migrations.includes("0027_lark_mail_review_decisions.sql"));
  assert.ok(migrations.includes("0028_acquisition_sector_summary_indexes.sql"));
  assert.ok(migrations.includes("0029_acquisition_inbox_reply_indexes.sql"));
});

test("acquisition draft migration defaults to its allowed review-ready state", async () => {
  const sql = await readFile(new URL("../../../migrations/0017_acquisition_pipeline.sql", import.meta.url), "utf8");
  const table = /CREATE TABLE IF NOT EXISTS acquisition_outreach_drafts \(([\s\S]*?)\n\);/.exec(sql);
  assert.ok(table, "approved acquisition outreach drafts table must exist");
  assert.match(table[1], /status TEXT NOT NULL DEFAULT 'review_ready'\s+CHECK\(status IN \('held','review_ready','cancelled'\)\)/);
  assert.doesNotMatch(table[1], /DEFAULT 'ready_for_owner_send'/);
});

test("anonymous analytics migration enforces daily caps with short-lived event identifiers", async () => {
  const sql = await readFile(new URL("../../../migrations/0022_anonymous_analytics_aggregate.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS anonymous_analytics_daily_counts/);
  assert.match(sql, /event_count BETWEEN 1 AND 10000/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS anonymous_analytics_event_receipts/);
  assert.match(sql, /CREATE TRIGGER IF NOT EXISTS anonymous_analytics_daily_cap_before_insert/);
  assert.match(sql, /CREATE TRIGGER IF NOT EXISTS anonymous_analytics_count_after_insert/);
});
