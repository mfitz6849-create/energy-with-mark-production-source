# Energy With Mark — Production D1 migration release operations

**Purpose:** Finish the existing whole-business-system Production deployment safely. This is an execution guide, **not proof of execution**, and the steps below are **not automatically invoked** by Pages, Workers or GitHub Actions.

## Authoritative status (29 October 2026)

- Existing Production D1: `ewm-business-crm`; binding `DB`.
- Production D1 ID: `ea90fda8-560e-470b-bda5-97aabb56af51`.
- Preview D1 ID: `8ba3fbec-45bf-4944-be51-ad9df301dd1d` — never target this in Production.
- Owner-authenticated preflight v4: **16 migrations applied**, ending `0016_assessment_reports.sql`. Ten remain, `0017`–`0026`.
- Aggregate preflight: 0 people, 0 properties, 0 opportunities, 0 bill files; no detected orphan links, byte discrepancies, or missing bill triggers. Other tables may contain records and must not be assumed empty.
- `recovery_bookmark.state=primary_session_bookmark_observed`: candidate bookmark exists. **No restore was tested, and a direct backend-version or Time Travel REST check is not recorded.** Do not paste the bookmark into GitHub logs.
- All 26 original SQL files are staged on `clean-slate-pages`; first 16 have identical Git blob hashes to integration. The accompanying exact-file validation is at `.github/scripts/validate-production-d1.mjs`.
- The integrated application is still at `integration/one-system-20261028`, draft PR #111. The real scheduled Worker Production build tracks `main`, **not** `clean-slate-pages`. Do not assume a Pages release updates that Worker.

## Required evidence before applying SQL

1. In the existing, authorised Cloudflare account, verify the D1 **exact ID/name** and `version: production` using `npx wrangler d1 info ewm-business-crm`, or the equivalent authenticated Cloudflare account API. Cloudflare says legacy alpha databases stopped accepting live SQL after 22 August 2024, which strongly suggests this actively queried database uses the new backend, but record direct account confirmation.
2. Confirm Time Travel is operational on the same D1 identity with **read-only** `npx wrangler d1 time-travel info ewm-business-crm`. Record the current bookmark privately, not in source or issue comments. Do not execute `time-travel restore` on Production to test — restore overwrites the live database. Cloudflare Time Travel costs no extra; Workers Free retention is seven days and Workers Paid thirty days.
3. Check current actual Production health, canonical site owner Access, and `/api/crm/production-release-preflight` again. Require the same ordered 16-name prefix and `aggregate_checks_clear_backup_required` with no new data or anomalies. If anything changed, stop and reconcile.
4. Confirm a tested or otherwise credible recovery procedure and responsible owner. Because migration 0025 replaces a table, assess all existing bills again, even though the previous checked count was zero. If needed, obtain a private, independent export. Never export real customer data to a public build log.
5. Check that the existing scheduled Worker and Lark are not sending during this release window. Do not globally enable or disable customer communication without a verified release-specific reason.

## Execute only after the above gates

Use the **reviewed Production branch checkout** and its exact migration source:

```bash
node .github/scripts/validate-production-d1.mjs
node --test .github/tests/production-d1-inventory.test.mjs
npx wrangler d1 info ewm-business-crm --config workers/energy-with-mark-follow-up/wrangler.production-migrations.jsonc
npx wrangler d1 time-travel info ewm-business-crm --config workers/energy-with-mark-follow-up/wrangler.production-migrations.jsonc
```

Immediately before the apply, confirm the source validator still passes and the D1 migration ledger remains exactly 16. Only with authenticated Cloudflare credentials and verified recovery evidence:

```bash
npx wrangler d1 migrations apply ewm-business-crm --remote --config workers/energy-with-mark-follow-up/wrangler.production-migrations.jsonc
```

**Do not add `--local`. Never run against the Preview database.** Cloudflare documentation states `migrations apply` captures a backup and rolls back an unsuccessful individual migration, not the entire preceding sequence.

## Independent after-apply evidence

1. Owner-authenticated Production preflight must report all **26 names** in exact order and the required tables present. The current preflight's `migration_safety` only tests the 16-name baseline and will then return `history_not_eligible`; that is expected until its post-release validator is implemented. Do not misreport it as a failed data-integrity check.
2. Read the live D1 `d1_migrations` ledger and schema independently. Confirm `customers`, `acquisition_prospects`, `social_creatives` and `owner_unavailability_blocks` all exist, that customer/opportunity foreign keys are healthy and `bill_documents` data/size/hash checks match the pre-apply baseline.
3. No outbound sends merely from schema application. Confirm Worker schema compatibility before activating or realigning schedules.
4. Promote the existing integrated Pages application to Production only after its release tests/health and customer-form gates pass. Align the **real Worker Production branch** separately, with its cron, Lark permissions, D1 and idempotency confirmed.
5. Test enquiry → reference → secure bill upload → owner review; then report creation/proposal, Lark handling, Today/Calendar, social and prospecting. Use the agreed Ready / In Use / Operational evidence stages for each workflow. A built route is not evidence of customer use.

## Safe stop and recovery

Stop immediately for wrong database ID, divergent migration ledger, SQL hash mismatch, missing bookmark support, unexpected live records, bill-data mismatch, failed migrations, Worker/data incompatibility or any unapproved external send. Save error descriptions without tokens, bookmarks, customer data, or bill contents. A full D1 Time Travel restore **overwrites the database** and must only be used with an owner-authorised incident recovery decision.

Authoritative references:
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/workers/wrangler/commands/d1/
- https://developers.cloudflare.com/d1/platform/alpha-migration/

Current release tracker: GitHub issue #121. Actual migration status at authoring: **16/26 applied; no migration executed by this document**.
