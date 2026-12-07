import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateContentBatch, contentBatchCanonical } from "../../../functions/content-calendar-policy.mjs";

const future = new Date(Date.now() + 86400000).toISOString();
function batch() {
  return { batch_id: "test-batch-2026", name: "Synthetic education batch", items: Array.from({ length: 10 }, (_, i) => ({
    id: `post-${i + 1}`, platform: "facebook", audience: "residential", format: "post", title: `Energy topic ${i + 1}`,
    caption: "A careful educational note about checking your current bill and understanding its limits before comparing options.",
    alt_text: "Illustration of a household reviewing an electricity bill at a table.", source_note: "Source: synthetic content fixture only; verify any factual claim before publication.",
    call_to_action: "Explore the calculator", destination_path: "/calculator/", publish_at: future, hashtags: [],
  })) };
}

test("accepts ten complete scheduled-content drafts and produces a stable approval fingerprint", () => {
  const first = validateContentBatch(batch());
  const second = validateContentBatch(batch());
  assert.equal(first.ok, true);
  assert.equal(first.value.items.length, 10);
  assert.equal(contentBatchCanonical(first.value), contentBatchCanonical(second.value));
});

test("holds incomplete batches and unsupported destinations before CRM writes", () => {
  const short = batch(); short.items.pop();
  assert.match(validateContentBatch(short).error, /exactly ten/);
  const unsafe = batch(); unsafe.items[2].destination_path = "https://example.invalid/";
  assert.match(validateContentBatch(unsafe).error, /supported Energy With Mark destination/);
});

test("rejects unsupported savings claims and unpermissioned customer stories", () => {
  const claims = batch(); claims.items[0].caption += " Guaranteed savings for every customer.";
  assert.match(validateContentBatch(claims).error, /unverified/);
  const story = batch(); story.items[0].caption = "A customer said the system was excellent, and everyone should buy one today.";
  assert.match(validateContentBatch(story).error, /permission/);
});

test("owner approval is hash-bound, protected, auditable and never publishes from the CRM page", async () => {
  const route = await readFile(new URL("../../../functions/api/crm/content-calendar.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../../../crm/content/content.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../../../migrations/0021_social_content_batches.sql", import.meta.url), "utf8");
  assert.match(route, /requireOwner\(request, env\)/);
  assert.match(route, /historical_records_preserved: true/);
  assert.match(route, /This earlier content calendar is read-only/);
  assert.match(route, /approved_sha256/);
  assert.doesNotMatch(route, /UPDATE social_content_batches SET state=/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS social_content_batches/);
  assert.match(migration, /approved_sha256 = content_sha256/);
  assert.match(route, /external_publication_started: false/);
  assert.doesNotMatch(route, /fetch\([^)]*(?:metricool|facebook|instagram|youtube)/i);
  assert.match(ui, /Archive only/);
  assert.match(ui, /\/crm\/social\//);
  assert.doesNotMatch(ui, /Approve this exact ten-post batch/);
  assert.match(route, /This earlier content calendar is read-only/);
});

