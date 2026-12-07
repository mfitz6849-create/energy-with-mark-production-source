import test from "node:test";
import assert from "node:assert/strict";
import { createImmutableManifest, sha256, SOCIAL_DESTINATIONS, validateCreative, validateProviderReport, validateVariant, verifyHostedAsset } from "../../../functions/social-content-policy.mjs";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { readdir, readFile as readMigration } from "node:fs/promises";
import { join } from "node:path";

const now = new Date("2026-10-26T00:00:00Z");
const creative = {
  concept: "How to compare a full year of energy bills",
  audience: "Australian homes",
  objective: "Help households understand seasonal variation",
  cta_url: "https://energywithmark.com.au/calculator/",
  research: [{ claim: "A full-year bill can show seasonal variation.", url: "https://energywithmark.com.au/privacy/", checked_at: "2026-10-26", recheck_by: "2026-11-26" }],
  caveats: ["This educational post is not a quote or savings guarantee."]
};
const variant = {
  platform: "facebook", account_label: "Energy With Mark Facebook", title: "Compare a full year",
  body: "A year of bills can reveal seasonal changes in your energy use. Compare the whole year before drawing conclusions.",
  hashtags: ["SolarAdvice"], cta_url: creative.cta_url, media_type: "image", account_id: "1205946702606091",
  asset_url: "https://energywithmark.com.au/assets/brand/ewm-lockup-horizontal.svg", asset_sha256: "a".repeat(64),
  rights_basis: "owner_created", rights_evidence: "Owner-created Energy With Mark logo artwork.",
  alt_text: "Energy With Mark logo on a clear background.", publish_at: "2026-11-10T00:00:00+11:00"
};

test("creative brief requires current cited evidence, limitations and approved CTA", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  assert.equal(validateCreative(creative).ok, true);
  assert.equal(validateCreative({ ...creative, research: [{ ...creative.research[0], url: "https://www.energy.gov.au/rebates" }] }).ok, true);
  assert.equal(validateCreative({ ...creative, research: [] }).ok, false);
  assert.equal(validateCreative({ ...creative, cta_url: "https://example.com" }).ok, false);
  assert.equal(validateCreative({ ...creative, research: [{ ...creative.research[0], checked_at: "yesterday" }] }).ok, false);
  assert.equal(validateCreative({ ...creative, research: [{ ...creative.research[0], recheck_by: "2026-10-26" }] }).ok, false);
  t.mock.timers.setTime(Date.parse("2026-11-26T00:00:00Z"));
  assert.equal(validateCreative(creative).ok, false);
});

test("finished platform variants require rights, supported media, exact-host asset, alt text and future slot", () => {
  assert.equal(validateVariant(variant, now).ok, true);
  assert.deepEqual(Object.keys(SOCIAL_DESTINATIONS).sort(), ["facebook", "instagram", "tiktok", "youtube"]);
  assert.equal(validateVariant({ ...variant, account_id: "another-facebook-page" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, platform: "linkedin" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, asset_url: "https://127.0.0.1/private" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, asset_url: "https://energywithmark.com.au@evil.example/file.jpg" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, asset_url: "https://energywithmark.com.au/assets/post.png#private" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, media_type: "carousel" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, rights_evidence: "" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, publish_at: "2026-10-25T00:00:00Z" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, platform: "youtube", media_type: "image" }, now).ok, false);
  assert.equal(validateVariant({ ...variant, platform: "youtube", media_type: "video", youtube_made_for_kids: null }, now).ok, false);
  assert.equal(validateVariant({ ...variant, platform: "youtube", account_id: SOCIAL_DESTINATIONS.youtube.account_id, media_type: "video", youtube_made_for_kids: true }, now).ok, true);
  assert.equal(validateVariant({ ...variant, account_id: "" }, now).ok, false);
});

test("exact batch digest binds every selected platform item and rejects duplicate or oversized batches", async () => {
  const item = { item_id: "v1", creative_id: "c1", revision: 1, platform: "facebook", account_id: "page-123", item_sha256: "c".repeat(64), asset_sha256: "a".repeat(64), text_sha256: "b".repeat(64) };
  const batch = await createImmutableManifest([item], "b1", "2026-10-26T00:00:00Z");
  assert.equal(batch.ok, true);
  assert.equal(batch.manifest.owner_approval_required, true);
  assert.equal(batch.manifest.items[0].action_key, await sha256(`ewm-social-action-v1:b1:${item.item_id}:${item.item_sha256}`));
  assert.equal(batch.manifest.items[0].action_key, (await createImmutableManifest([item], "b1", "2026-10-26T00:00:00Z")).manifest.items[0].action_key);
  assert.notEqual(batch.manifest.items[0].action_key, (await createImmutableManifest([item], "b2", "2026-10-26T00:00:00Z")).manifest.items[0].action_key);
  assert.equal(batch.manifest_sha256, await sha256(JSON.stringify(batch.manifest)));
  assert.equal((await createImmutableManifest([item, item], "b2")).ok, false);
  assert.equal((await createImmutableManifest([{ ...item, item_sha256: "" }], "b2")).ok, false);
  assert.equal((await createImmutableManifest(Array.from({ length: 11 }, (_, i) => ({ ...item, item_id: `v${i}`, creative_id: `c${i}` })), "b3")).ok, false);
});

test("provider report is recorded as unverified and never establishes publication by itself", () => {
  const item = { item_id: "v1", item_sha256: "c".repeat(64) };
  const report = { item_id: "v1", item_sha256: item.item_sha256, provider: "metricool", provider_post_id: "p-1", provider_url: "https://app.metricool.com/planner/p-1", reported_state: "scheduled" };
  assert.deepEqual(validateProviderReport(report, item), { ok: true, evidence_class: "owner_reported_unverified", operational_status: "reported_unverified" });
  assert.equal(validateProviderReport({ ...report, item_sha256: "d".repeat(64) }, item).ok, false);
});

test("hosted asset verification checks actual bytes, MIME and bounded size", async () => {
  const bytes = new TextEncoder().encode("synthetic image bytes");
  const hash = await sha256(bytes);
  const fetcher = async () => new Response(bytes, { status: 200, headers: { "content-type": "image/png", "content-length": String(bytes.length) } });
  const proof = await verifyHostedAsset("https://energywithmark.com.au/assets/test.png", hash, "image", fetcher);
  assert.equal(proof.verified_sha256, hash);
  assert.equal(proof.size_bytes, bytes.length);
  await assert.rejects(() => verifyHostedAsset("https://evil.example/file.png", hash, "image", fetcher), /URL or digest is invalid/);
  await assert.rejects(() => verifyHostedAsset("https://energywithmark.com.au/assets/test.png", "f".repeat(64), "image", fetcher), /digest does not match/);
  await assert.rejects(() => verifyHostedAsset("https://energywithmark.com.au/assets/test.png", hash, "video", fetcher), /does not match/);
  const oversized = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(50 * 1024 * 1024)); controller.enqueue(new Uint8Array(1)); controller.close(); }
  }), { status: 200, headers: { "content-type": "image/png" } });
  await assert.rejects(() => verifyHostedAsset("https://energywithmark.com.au/assets/large.png", hash, "image", async () => oversized), /exceeds the 50 MB limit/);
});

test("owner API protects the workspace and requires same-origin writes; UI renders data as text-safe values", async () => {
  const api = await readFile(new URL("../../../functions/api/crm/social-workspace.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../../../crm/social/social.js", import.meta.url), "utf8");
  assert.match(api, /requireOwner/);
  assert.match(api, /isOwnerApplicationHost/);
  assert.match(api, /request\.headers\.get\("origin"\)\s*!==\s*new URL\(request\.url\)\.origin/);
  assert.match(api, /provider_execution: "not_started"/);
  assert.match(api, /owner_reported_unverified/);
  assert.match(api, /automatic_publishing: false/);
  assert.match(api, /publication_requires_separate_public_readback: true/);
  assert.match(api, /account_id/);
  assert.match(api, /SOCIAL_DESTINATIONS/);
  assert.match(api, /provider_brand_id: "7085066"/);
  assert.match(api, /youtube_made_for_kids/);
  assert.match(api, /function readJsonBounded/);
  assert.match(api, /total > limit/);
  assert.match(api, /searchParams\.get\("batch_review"\)/);
  assert.match(api, /status='pending_owner_approval'/);
  assert.match(api, /sha256\(batch\.manifest_json\) !== batch\.manifest_sha256/);
  assert.match(api, /String\(input\.manifest_sha256 \?\? ""\) !== batch\.manifest_sha256/);
  assert.match(api, /async function verifyManifestForOwnerReview/);
  assert.match(api, /verifySocialPostMedia\(env,item\.asset_url,item\.asset_sha256,item\.media_type\)/);
  assert.match(api, /idempotency_field: "action_key"/);
  assert.equal((api.match(/verifyManifestForOwnerReview\(env,batch\.manifest_json, batch\.manifest_sha256\)/g) ?? []).length, 3);
  assert.match(ui, /const escape=/);
  assert.match(ui, /social-media-preview/);
  assert.match(ui, /Review exact batch items/);
  assert.match(ui, /syncDestination/);
  assert.match(ui, /manifest_sha256:approve\.dataset\.hash/);
  assert.match(ui, /manual and has not been recorded as received/);
  assert.match(ui, /download-work-order/);
  assert.match(ui, /copy-work-order/);
});

test("all numbered migrations apply in order and Section 9 tables enforce immutable revisions and exact batch membership", async () => {
  const migrationsDir = new URL("../../../migrations/", import.meta.url);
  const names = (await readdir(migrationsDir)).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  const migrationNumbers = names.map(name => Number(name.slice(0, 4)));
  assert.ok(migrationNumbers.length >= 24);
  assert.deepEqual(migrationNumbers, Array.from({ length: migrationNumbers.length }, (_, index) => index + 1));
  assert.ok(names.includes("0022_anonymous_analytics_aggregate.sql"));
  assert.ok(names.includes("0023_social_content_workspace.sql"));
  assert.ok(names.includes("0024_customer_relationships.sql"));
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of names) {
      if (name === "0031_campaign_approval_limits.sql") {
        // Existing owner-approved campaign authority is an out-of-band policy
        // table; this schema-only fixture stays empty and authorises no campaign.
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
      db.exec(await readMigration(new URL(name, migrationsDir), "utf8"));
    }
    const count = db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name LIKE 'social_%'").get().count;
    // Direct native receipts are an additional reporting-only social_* table;
    // they do not alter the existing six production/approval tables.
    assert.equal(count, 7);
    const nativeColumns=new Set(db.prepare("PRAGMA table_info(social_native_schedule_receipts)").all().map(x=>x.name));
    assert.equal(nativeColumns.has("provider_post_id"),true);
    assert.equal(nativeColumns.has("evidence_class"),true);
    const variantColumns = new Set(db.prepare("PRAGMA table_info(social_variants)").all().map(column => column.name));
    assert.equal(variantColumns.has("account_id"), true);
    assert.equal(variantColumns.has("youtube_made_for_kids"), true);
    db.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,created_by) VALUES (?,?,?,?,?,?,?,?,?)").run("c1",1,"A useful energy topic","Australian homes","Explain one decision","https://energywithmark.com.au/calculator/","[]","[]","owner@example.invalid");
    db.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,created_by) VALUES (?,?,?,?,?,?,?,?,?)").run("c1",2,"A revised energy topic","Australian homes","Explain one decision","https://energywithmark.com.au/calculator/","[]","[]","owner@example.invalid");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM social_creatives WHERE id='c1'").get().count,2);
    assert.throws(() => db.prepare("INSERT INTO social_creatives (id,revision,concept,audience,objective,cta_url,research_json,caveats_json,created_by) VALUES (?,?,?,?,?,?,?,?,?)").run("c1",2,"Duplicate revision","Australian homes","Explain one decision","https://energywithmark.com.au/calculator/","[]","[]","owner@example.invalid"));
  } finally { db.close(); }
});

