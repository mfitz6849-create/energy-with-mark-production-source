# Energy With Mark — Section 2 controlled schema release

This note records **implemented code**, not proof of a completed Production migration.

## Single owner application, existing D1 binding

- Canonical source branch: `clean-slate-pages` (NOT proof the custom domain uses that SHA).
- Customer app: `energywithmark.com.au`, protected owner workspace `/crm/`.
- Existing Pages `DB` binding points at D1 database `ewm-business-crm`.
- Owner UI: `/crm/setup/` inside the existing CRM, linked as **System readiness**.
- Read-only owner audit: `GET /api/crm/section2-schema` (verified Cloudflare Access owner JWT required).
- Summary health: `GET /api/health` emits `section2_schema` (does not write D1).
- Explicit migration action: `POST /api/crm/section2-migrate` through same-origin CRM only.

Normal CRM GET routes and scheduled Worker cron MUST NEVER mutate the schema.

## Exact SQL and migration history

The runner uses the reviewed SQL files already in the repository:

1. `0014_lark_mail_folder_sync_state.sql`
2. `0015_proposal_delivery.sql`
3. `0016_assessment_reports.sql`

The checked-in SQL is retained verbatim in the fixed allowlisted migration inventory; tests check byte parity against the canonical files. SQL cannot come from a user or browser field. Each migration's DDL and corresponding insert into `d1_migrations(name)` run in a single D1 `batch()`, which Cloudflare documents as atomic. The action validates object types and required columns and refuses incomplete/untracked/misordered history.

The action never touches customer tables except for the relationships within new table definitions, never sends a customer message, and cannot be called anonymously. It requires a signed owner identity, exact Production host, same-origin request, a dedicated custom header, an exact confirmation body and an available D1 first-primary session bookmark for recovery.

**Do not trigger the action automatically.** A deliberate owner-approved submission from the existing CRM is mandatory. Review Cloudflare D1 Time Travel retention (7 days on Workers Free, 30 days on paid, for supported production D1 backend). Restoring a DB is destructive and requires a separate authorised operation.

## Verification order

1. Independently read the actual canonical domain's `/api/health` response and confirm `source_commit` contains the migration UI and route. A GitHub merge or green Cloudflare Preview build is not a Production deployment.
2. Open the owner CRM under a genuine authenticated session; open System readiness.
3. Check the actual, read-only `/api/crm/section2-schema` result. All expected objects, types, essential columns and `d1_migrations` records are required for `ready`. Missing migration records with present tables must be treated as `untracked_schema`, never auto-corrected without a full review.
4. If the UI indicates setup is allowed, explicitly approve it once. The server independently checks ordering and recovery bookmark before any write and runs only pending fixed migrations.
5. Independently read back the owner schema audit and public categorical health `section2_schema=ready`; record deployment SHA, time, migration history, object counts and recovery evidence without customer PII.
6. Continue the **entire** owner-authenticated synthetic sales journey (enquiry → CRM → bill → report → proposal → follow-up → handover) and consolidate all defects before another repair pass.
7. Keep prospecting, campaigns and public publishing disabled until customer handling is genuinely Ready and the owner authorises acquisition.

## Known limits

- Cloudflare API/Browser execution from ChatGPT has not independently confirmed the canonical Production deployment or actual D1 status; do not claim `READY` or `OPERATIONAL` without those receipts.
- GitHub Actions failures have been reported as a GitHub spending restriction before runner execution. Cloudflare successful build checks alone do not replace authenticated runtime acceptance.
- If old implicit bootstrap created schema objects without corresponding `d1_migrations` history, the new controlled endpoint **fails closed**. Reconcile the specific prior migration with native Wrangler tooling or separately audited, precise DDL evidence; do not fabricate migration history.

## Cloudflare branch split — corrected evidence (26 October 2026)

**Do not assume the GitHub default branch is Cloudflare Pages Production.** The previous note incorrectly treated `clean-slate-pages` Pages builds as definitively Preview builds merely because the check UI labelled the immutable URL "Preview URL". That label alone is insufficient.

The most recent independent, controlled GitHub/Cloudflare checks show:

- **Pages project `energy-with-mark-business`:** commits to `main` have an explicit **Branch Preview URL**, for example `https://main.energy-with-mark-business.pages.dev` from safely merged PR #97 (commit `1c183b8`). In contrast, checks for `clean-slate-pages` at `57d4bdc` did not provide a branch Preview alias. This is strong evidence that Pages Production uses **`clean-slate-pages`**, not `main`. Actual account settings and canonical-domain runtime still require confirmation.
- **Worker `energy-with-mark-follow-up`:** commits to `main` produce checks under `/workers/services/view/energy-with-mark-follow-up/production/builds/...`; commits to `clean-slate-pages` produce checks under `/production/previews/clean-slate-pages/builds/...`. The Worker Production build channel therefore appears to use **`main`**.
- A new read-only Production Worker D1 schema audit, `GET /health/section2`, was merged to `main` via PR #98 at `f47e061`, with a successful Worker Production build. It reports aggregate counts and migration-history readiness without reading customer records, sending emails or changing SQL schema. Its actual live URL/response are not yet independently verified.
- PR #96 proposing a whole-repository merge from clean-slate to main was **closed unmerged as superseded**, avoiding conflicts in 33 overlapping source files and preserving the divergent history.
- The `main` health marker from PR #97, `production_branch_probe: "ewm-main-deploy-route-20261026"`, is **not a marker for the Pages canonical Production site** if main is a Pages Preview branch; it merely proves delivery to the main-based Preview/Worker build channels.

**Do not restart a whole-repository merge to fix this branch split.** Preferred correction is to align the existing scheduled Worker Production branch with `clean-slate-pages` through its Cloudflare Settings > Build > Branch control **after verifying compatibility and schema**, or carry only safely verified Worker functionality into `main`. It must never be switched while outstanding SQL migrations could break a scheduled job or initiate unapproved sending.

### Required real-production evidence

1. Read `https://energywithmark.com.au/api/health` and verify `section2_release_fingerprint: "s2-controlled-migration-20261026-v3"`, released in source at `57d4bdc`. Confirm Cloudflare Pages actual production branch and bound D1 identity if direct account access is available.
2. Read the owner-protected `/api/crm/section2-schema` within the actual canonical Production site for detailed object, column and `d1_migrations` history; the Production Worker provides a second aggregate check at `/health/section2` if its exact active Worker URL is available.
3. Run the explicit, audited owner-authorised migration 0014–0016 **only if** the preflight is eligible, bookmark/recovery is available and the actual target is verified. Never execute migration through GET or cron.
4. Verify the full end-to-end controlled owner customer handling journey; do not enable customer acquisition or unapproved sending.

The ChatGPT GitHub connector can update branches and code but cannot administer Cloudflare project Branch control or authenticate to the protected owner CRM. Build-check success must not be presented as actual deployed-schema or whole-business acceptance.

## Lark Mail timestamp integrity and assessment Sent confirmation (29 October 2026)

The integrated Lark `batch_get` message response exposes `internal_date` as a string Unix timestamp (the public Lark/Feishu mail API examples show **milliseconds** such as `1682377086000`). The earlier CRM mail sync accepted 10–16 digits, but directly ran `new Date(Number(internal_date))`; a 10-digit seconds-style value was incorrectly interpreted as 1970 milliseconds, and a 16-digit value could throw a `RangeError`, interrupting synchronisation.

The integration branch now uses `functions/lark-message-time.mjs` to normalize plausible 10-digit seconds / 13-digit milliseconds / 16-digit microseconds, rejecting malformed, implausibly old or too-far-future timestamps with a safe `null`. Although milliseconds are the documented provider form, the other two precision forms are handled defensively without inferring a missing timestamp. It preserves `internal_date` and `folder_id` from the metadata response when a full-body response omits them, retaining the requested folder when both omit the field.

An assessment may transition from `accepted_by_lark` to `sent_confirmed` **only when** the matching Sent message supplies a valid actual timestamp, in addition to the existing matching recipient, subject, PDF filename and body evidence. The former fallback `confirmedAt = receivedAt ?? syncedAt` has been removed: syncing an email does not prove when it was sent. Inbox review timestamps may still fall back to `syncedAt` for an internal *review task*, not as delivery evidence.

The `.github/tests/lark-message-time.integration.test.mjs` suite validates timestamp formats, range rejection, missing metadata fallback and the strict Sent-confirmation gate; the free Cloudflare Worker build runs it with the existing proposal, assessment and Pages Functions tests. This is a **read/write code change only in the integration branch**. No live mailbox API request, database correction/backfill, customer message, Production deployment or migration is implied. Any old erroneous `lark_mail_messages.received_at` values must be reviewed separately, using read-only real-row evidence before an authorised correction; do not overwrite historical customer records automatically.

