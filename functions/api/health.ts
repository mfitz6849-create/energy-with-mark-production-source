import type { Env } from "../_auth";
import { section2SchemaStatus } from "../../workers/energy-with-mark-follow-up/src/section2-schema-bootstrap.js";
import { ownerAvailabilitySchemaStatus } from "../../functions/owner-availability-readiness.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?, ?, ?)",
    ).bind("people", "opportunities", "enquiries", "activity_events").all<{ name: string }>();
    const actual = new Set((tables.results ?? []).map(row => row.name));
    const required = ["people", "opportunities", "enquiries", "activity_events"];
    if (required.some(name => !actual.has(name))) {
      throw new Error("D1 is missing a required CRM table");
    }
    return json({
      ok: true,
      service: "energy-with-mark",
      // Stable release fingerprint: proves which release code reached the public route
      // even when CF_PAGES_COMMIT_SHA is unavailable in Pages Functions runtime.
      section2_release_fingerprint: "s2-controlled-migration-20261026-v3",
      ...( /^[a-f0-9]{40}$/i.test(String(env.CF_PAGES_COMMIT_SHA ?? "").trim()) ? {
        release: `pages-${String(env.CF_PAGES_COMMIT_SHA).trim().slice(0, 12)}`,
        source_commit: String(env.CF_PAGES_COMMIT_SHA).trim(),
      } : {}),
      database: "reachable",
      schema: "crm_ready",
      // A table count cannot establish migration readiness; independently check
      // tables, indexes, triggers, columns and Wrangler's recorded migration history.
      owner_availability_schema: await ownerAvailabilitySchemaStatus(env.DB),
      section2_schema: await section2SchemaStatus(env.DB).then(
        result => result.state
      ).catch(() => "unavailable"),
      checked_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check failed", error instanceof Error ? error.message : "Unknown error");
    return json({ ok: false, service: "energy-with-mark", database: "unavailable" }, 503);
  }
};
