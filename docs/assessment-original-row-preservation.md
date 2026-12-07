# Assessment-release gate — original customer and bill row preservation

**Status:** tooling implemented on the integration branch, **not** an executed/live D1 preservation certificate. This document does not authorise Preview writes, open a customer route, or approve Production deployment.

## Scope and purpose

The earlier Stage 3C upload returned HTTP 503 after storing the report, so #116 additionally requires proof that *every original customer/business row* remains byte-for-byte equivalent before and after a fresh, separately authorised synthetic-only upload. Table counts alone are inadequate: a changed record can leave the count unchanged.

The offline checker is `.github/scripts/d1-original-row-audit.mjs`. It does **not** connect to Cloudflare or any provider, and writes nothing to D1. It compares exact canonical JSON values of complete rows using an ephemeral in-process HMAC key. It does not log raw values, emails, row IDs, attachment contents, or HMAC digests. Test coverage is in `.github/tests/d1-original-row-audit.test.mjs`, enforced as part of the Cloudflare Worker build gate.

Protected tables, all of which must be exported completely: `people`, `enquiries`, `opportunities`, `properties`, `opportunity_properties`, `bill_documents`, `lark_mail_messages`, `activity_events`, `assessment_reports`, `proposal_documents`, `assessment_delivery_queue`, `assessment_delivery_receipts`.

The `assessment_report_storage_usage` ledger is checked **separately** by its `used_bytes` delta. A valid new report ordinarily adds precisely one report, one activity audit and exactly its PDF byte length to this ledger. A duplicate HTTP 409 must add zero rows and zero ledger bytes. Other changes fail the quiet synthetic-only acceptance check. Never delete or roll back a customer row merely to satisfy the checker.

## Required protected snapshots

Collect from the **same isolated Preview D1 database** using an independently authorised **read-only** operator session. Record database ID, timestamp, full SQL result counts, Cloudflare source/deployment SHA, schema versions and the read-only query receipt. For each of the 12 tables, use `SELECT * FROM <table>` and independently verify `SELECT COUNT(*) FROM <table>`; keep all columns (including exact BLOB bytes or a stable, lossless representation) with the same serialization method for both captures. Read `SELECT used_bytes FROM assessment_report_storage_usage WHERE id=1`. Do not use Production or concatenate rows from different databases.

Format each securely retained local JSON export as follows; all 12 table keys and counts are mandatory:

```json
{
  "schema": "ewm-d1-original-rows-read-only/v1",
  "source": {
    "database_id": "8ba3fbec-45bf-4944-be51-ad9df301dd1d",
    "captured_at": "2026-10-28T00:00:00.000Z",
    "complete_read_only_export": true,
    "assessment_storage_used_bytes": 0,
    "table_row_counts": {
      "people": 0,
      "enquiries": 0,
      "opportunities": 0,
      "properties": 0,
      "opportunity_properties": 0,
      "bill_documents": 0,
      "lark_mail_messages": 0,
      "activity_events": 0,
      "assessment_reports": 0,
      "proposal_documents": 0,
      "assessment_delivery_queue": 0,
      "assessment_delivery_receipts": 0
    }
  },
  "tables": {
    "people": [],
    "enquiries": [],
    "opportunities": [],
    "properties": [],
    "opportunity_properties": [],
    "bill_documents": [],
    "lark_mail_messages": [],
    "activity_events": [],
    "assessment_reports": [],
    "proposal_documents": [],
    "assessment_delivery_queue": [],
    "assessment_delivery_receipts": []
  }
}
```

**The zeros above are merely an empty format example, not verified database counts.** Use independently measured counts and unfiltered rows from actual snapshots. The tool checks that row counts match the supplied arrays, but cannot attest that a supplied export is genuinely complete, that DB connection credentials were correct, or that the SQL was read-only. Independent D1 source receipts remain mandatory. Blob encoding must be consistent for before/after, or differences will be reported (never hidden).

## Later authorised execution order

1. Verify all temporary Preview feature flags remain disabled and outbound Lark, OpenSolar, Calendar and social paths blocked. Preserve existing Production and customer records. Use **a new, separately approved synthetic-only fixture**, not the rejected Stage 3C handoff/report. This instruction is not approval to enable a Preview switch.
2. Once the new fixture, consent and handoff are genuinely in place, capture a **before-upload** full protected snapshot on the Preview DB.
3. Submit one owner-authenticated same-origin report upload and record actual HTTP 201 and returned report ID, file hash and report state. Capture the **after-201** full protected snapshot.
4. Compare exactly one added report, exactly one added activity event and the PDF's exact added byte length in the ledger:

```sh
EWM_AUDIT_STAGE=created EWM_AUDIT_PDF_BYTES=ACTUAL_PDF_BYTE_COUNT \
  node .github/scripts/d1-original-row-audit.mjs \
  --before audit/private/before.d1-raw-snapshot.json \
  --after audit/private/after-201.d1-raw-snapshot.json
```

5. Repeat the *identical* upload, require HTTP 409, then capture an **after-409** snapshot. Compare no new row or ledger changes:

```sh
EWM_AUDIT_STAGE=duplicate \
  node .github/scripts/d1-original-row-audit.mjs \
  --before audit/private/after-201.d1-raw-snapshot.json \
  --after audit/private/after-409.d1-raw-snapshot.json
```

6. Independently verify the matching report ID, audit event, storage ledger value, no assessment approval, no Lark Sent record, no OpenSolar/customer send and no unexpected activity rows. A row-preservation pass alone is **not** full acceptance. Re-disable the approved temporary Preview switch, redeploy and recheck both POST denials before considering Production.

## Privacy and evidence handling

Raw snapshots contain sensitive customer and bill fields. **Never commit, upload to PR comments, paste into chat, email, publish or log raw snapshots**. Keep them only on the authorised secured execution machine under `audit/private/` (ignored by Git), with restricted access and a suitable retention/deletion policy. Do not use a paid audit service. The tool generates a random comparison HMAC key for each invocation and prints only protected table names, baseline/current row counts, missing/changed-row counts and expected/actual additions. Even a `PASS` is conditional on source completeness, authenticated DB binding and independent query evidence.

At present those three raw captures and the fresh live upload receipts have **not** been obtained, so #116 remains open. GitHub Actions runner failures before step execution remain a separate release issue.

## Owner-only read-only release observations (29 October 2026)

The integration branch now provides `/crm/release/` and owner-authenticated `GET /api/crm/release-evidence`. This performs **constant, aggregate SELECT-only queries** on the bound CRM database. It reports which relevant tables exist, their row counts and a small set of assessment/delivery status totals. On an isolated Cloudflare Pages Preview host, it also checks the pinned Preview D1 identity using the existing Preview environment identity guard and displays whether the Stage 3C write flag is disabled. No customer names, addresses, messages, bill contents, attachment bytes, row IDs or source records appear in the response.

The first Preview deployment of this page uncovered a separate routing defect: `/functions/api/_middleware.js` used a restrictive `previewApiAccess` allowlist that **omitted** `GET /api/crm/release-evidence`. Static HTML deployed successfully but the API would have returned 423 even after a verified Preview D1. This is now repaired in `functions/preview-api-policy.mjs` with an **exact pathname, GET-only, no-query** exception. It still runs *after* independent Preview D1 identity, migration-history and schema verification in the middleware and *before* the endpoint's Cloudflare Access owner JWT check. All write methods and unrelated customer API routes stay denied. A new `.github/tests/release-evidence-preview-middleware.test.mjs` suite executes the actual Preview middleware with synthetic D1 responses and checks allowed and rejected methods, altered/missing bindings, and failure handling. This is tested code; it is **not** an observed authenticated browser-session receipt.

This is **observational preflight**, not the protected before/after snapshots required by #116. Even if the database identity is verified, the test write flag is disabled, and counts are readable, the view intentionally labels authenticated HTTP 201/409 proof, byte-for-byte original-row preservation, actual OpenSolar/Class A provider approval and GitHub Actions green as **not attested**. This view has no POST route, does not set Preview flags, has no test fixture registration action and cannot authorise customer sending. Missing or failed table queries are explicitly reported as incomplete rather than silently treated as zero. Source/mock security tests are in `.github/tests/release-evidence-observer.test.mjs`, run under the full release contract suite of the Cloudflare Worker build.

Use this owner view as the first read-only diagnostic before any separately approved synthetic test; it is never a substitute for the full 12-table protected snapshots or the signed-owner HTTP receipt and duplicate verification described above. Do not reopen or replay the previously rejected Stage 3C fixture.

## Preferred alternative: direct Cloudflare D1 Read API (29 October 2026)

**Decision:** use the existing Cloudflare D1 **read-only** administrative API and the existing private `.github/scripts/d1-original-row-audit.mjs` checker, not a second application-facing endpoint that exposes full-row fingerprints. The experimental `release-row-fingerprints` endpoint and its Preview middleware permission were removed from the integration branch; the existing aggregate-only `/crm/release/` page remains.

Cloudflare officially supports `POST /accounts/{account_id}/d1/database/{database_id}/query` with a token scoped to **D1 Read**. The HTTP verb is POST for submitting SQL to the administrative query API, but every statement used for this task must be a reviewed `SELECT`; a read-only token must prohibit D1 modifications. The verified Preview database ID is `8ba3fbec-45bf-4944-be51-ad9df301dd1d`; **never use Production D1 `ea90fda8-560e-470b-bda5-97aabb56af51`**. Independently verify the account binding and Preview identity, all expected migrations and current writes-disabled flags before trusting the query output.

**Safe execution when an authenticated operator/connected machine is available:**
1. Authenticate outside chat with a least-privilege, **D1 Read-only** scoped Cloudflare API token limited to the Preview database/account as supported. Do not paste it into chats, source control, issues or build logs, and do not grant D1 Write.
2. Query Preview D1 schema, twelve complete protected tables and the assessment storage ledger through static reviewed read-only SQL. Verify each `SELECT *` result contains **all columns**, exact BLOB content in a lossless representation, and every row counted by a separate `SELECT COUNT(*)`. Respect pagination and Cloudflare API response limits. Keep raw results only on a secured authorised computer in ignored `audit/private/`; never place customer/bill rows into GitHub or chat.
3. Store pretest, after-HTTP-201 and after-duplicate-HTTP-409 snapshots with the precise `ewm-d1-original-rows-read-only/v1` format already documented above. Keep independent D1 query receipts and hashes. The source's real completeness, timestamp, binding and HTTP proof are external acceptance prerequisites; a copied JSON assertion alone does not prove them.
4. Use the existing offline checker to validate all prior rows unchanged, exactly one report plus one audit for a genuinely authorised new synthetic upload, expected PDF storage-ledger increase, and zero additional changes after the duplicate.
5. Retain the default-OFF Preview write gate and do **not** reuse the retired Stage 3C fixture. A fresh synthetic consent/handoff and explicit isolated test authorisation are still necessary before any HTTP upload; merely acquiring read-only access is not permission to mutate records or contact customers.

Official references:
- https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/
- https://developers.cloudflare.com/d1/wrangler-commands/
- https://developers.cloudflare.com/d1/best-practices/query-d1/

**Current blocker:** This chat lacks an authorised connected Cloudflare D1 Read token or online connected operator machine. The user declined the separate Work handoff, and an ordinary GitHub code connection cannot independently read the D1 database. Therefore this alternative is prepared and safer, but **no live D1 export or protected row-preservation certificate has been created**. Do not claim #116 closed or Production safe.

## Operator-ready private snapshot collector (29 October 2026)

The integration branch now contains a **Node.js 22-compatible, dependency-free** read-only client at `.github/scripts/collect-preview-d1-snapshot.mjs`, plus a synthetic regression suite `.github/tests/collect-preview-d1-snapshot.test.mjs` that is run by the broad Cloudflare Worker build gate. This completes the collector implementation without opening another application-facing API.

The collector is deliberately pinned to Cloudflare account `18cbe0c34116be33f23d7035671333b7` and Preview D1 ID `8ba3fbec-45bf-4944-be51-ad9df301dd1d`; its built-in query allowlist supports only verified schema identity, the exact ordered migration history, the assessment storage ledger, independent counts and fixed five-row pages of **SELECT-only** data for the twelve mandatory protected tables. It rejects unexpected API mutation signals, wrong D1 identity, incomplete migrations, incomplete pages, changing counts, missing rows and lossy PDF byte arrays. No unreviewed SQL, database selection, customer-selected identifiers, automatic fixture creation or write action is supported. Data is stored only on the operator's secured machine under ignored `audit/private/`, with exclusive-create permissions. A separate local receipts file contains only SQL statements, query row counts and Cloudflare Ray references, not customer row contents.

After the authorised operator has configured a fresh **D1 Read permission** token privately as environment variable `EWM_D1_READ_TOKEN` (never paste into a chat, GitHub issue or repository), open a local terminal at the repository root:

```sh
node .github/scripts/collect-preview-d1-snapshot.mjs --phase=before
# Only after separately authorised fresh synthetic upload succeeds with actual HTTP 201:
node .github/scripts/collect-preview-d1-snapshot.mjs --phase=after-201
# Only after exact duplicate request returns actual HTTP 409:
node .github/scripts/collect-preview-d1-snapshot.mjs --phase=after-409
```

Use the existing local `d1-original-row-audit.mjs` commands above to compare before → after-201 (expected +1 report and +1 activity; ledger +exact PDF bytes) and after-201 → after-409 (expected zero change). The collector also queries read-only SQLite schema metadata for every protected table using a fixed `SELECT name FROM pragma_table_info('<approved table>') ORDER BY cid` statement. It requires that each returned row has **every expected column exactly once**, including explicit nulls. It rejects missing or truncated `file_bytes` in all three document tables: original electricity bills (`bill_documents`), assessment PDFs and proposal PDFs, checking exact `byte_size` and integer byte arrays. This closes a prior partial-export risk where matching row counts and assessment/proposal PDF checks alone could have missed a missing customer field or corrupted bill BLOB. The schema SQL itself is immutable and scoped to the same twelve tables; Cloudflare's D1 SQL API is SQLite-compatible, but this schema-introspection query has not yet been verified against the live Preview database. Incomplete paired snapshot/receipt writes are cleaned up without overwriting pre-existing private evidence. Regression tests cover these cases.

The collector **does not perform HTTP uploads**, change any Preview flag, modify D1, or send mail. If the private snapshot file already exists it refuses to overwrite it; operators must review retention and use a new authorised environment when repeating a test, not quietly replace original evidence.

**Limitations:** Cloudflare REST API pages are individually read, not a single atomic snapshot. Counts before and after each table, the storage ledger, the exact Preview identity and migrations are cross-checked, but same-count concurrent modifications can still occur. Schedule a controlled quiescent validation window and require independent signed D1 source/HTTP receipts for full acceptance. Missing D1 Read credentials, a rejected remote connection, or unfinished live owner consent cannot be solved by tests alone. A synthetic mock test pass is only **Ready** evidence, not **In Use/Operational**.
