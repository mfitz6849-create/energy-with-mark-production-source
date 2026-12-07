import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Sent-folder sync state uses a reviewed migration, not runtime DDL", async () => {
  const worker = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../../../migrations/0014_lark_mail_folder_sync_state.sql", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /CREATE TABLE IF NOT EXISTS lark_mail_folder_sync_state/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS lark_mail_folder_sync_state/i);
  assert.match(migration, /backfill_complete INTEGER NOT NULL DEFAULT 0/i);
  assert.match(migration, /folder_id TEXT PRIMARY KEY/i);
});
