# Historical research recovery — live, guarded source-content intake
13 November 2026 · Existing Energy With Mark CRM / Library / 15-minute Worker

## Purpose
The private inventory of 3,053 ChatGPT Library file **references** is not the source file content. Until exact original bytes have been read, no content has entered the live business system. This procedure copies only selected, useful original research into the EXISTING private Cloudflare R2 bucket and creates one **internal review job** per original file. It never adds a prospect, grants email consent, creates an outreach draft, or publishes a claim.

## Routine for existing AI Business Manager / authorised Work
1. Prioritise owner-critical work, new qualified prospect supply and customer work first. Recover at most TWO useful original files per manager run, with no new scheduled task.
2. Read exact file content from the original connected ChatGPT Library entry using its `source_id` in the owner-only inventory. Compare filename/path and avoid duplicates. Prefer historical research notes that can correct operator identity, prior outreach, site equipment, tariff/funding guidance; check the existing 619 national research rows, campaign prospect table and sent/suppression history before suggesting any new prospect.
3. For a reasonably sized text/CSV/JSON/Markdown file (UTF-8 content 100–120,000 bytes), construct `ewm-historical-research-source-v1` JSON:
   - `schema`, exact `source_id`, `file_name`, `library_path`, full `content` string, `content_sha256` (SHA-256 of UTF-8 content), short `review_note` that names the main questions **without approving claims or contacts**.
4. Save that JSON as a safe ASCII filename ending `.json`, max 180 KB. Its wrapper transfer is the EXISTING internal Gmail-to-Lark courier: from `mark.fitzpatrick@classaenergy.com.au` to `mark@energywithmark.com.au`, subject `EWM INTERNAL TRANSFER V1 <uuid>`, body JSON with `schema:"ewm-business-internal-transfer-v1"`, `transfer_id` same uuid, `kind:"historical_research"`, exact `filename`, `sha256` of whole attached JSON bytes, and `bytes` exact attached size. One matching attachment only.
5. Before transferring, check the current D1 native job `idempotency_key='historical-review:'+source_id` and existing courier receipts. Do not resend identical source ID or hash.
6. Worker stages the email JSON **held**, then verifies: exact private original manifest identity, source file/path, UTF-8 SHA, bounded size, existing R2 snapshot key and D1 unique idempotency. It stores an owner-only source-text snapshot in existing R2 and creates a `historical_research_review` job with evidence and explicit holds. Invalid / conflicting files remain held. The original Library bytes cannot be independently authenticated by the Worker—intake is a curated snapshot, not a legal proof of file origin.
7. CRM Library shows per-source statuses: `catalogued_only`, `original content privately recovered; review pending`, or `review job completed`. Owner-only download retrieves the exact private snapshot; do not confuse with public website hosting.
8. Assigned specialist reads the snapshot, checks latest official sources and original organisation/recipient roles, compares canonical CRM IDs and no-contact/suppression history. Only a genuinely new verified official finding goes through `ewm-business-intelligence-v1` source-excerpt-checked Knowledge Hub intake; prospects still require all EXISTING Gate-A + Gate-B evidence. Every business-facing use still requires normal owner authorisation, where applicable.
9. Report verified downstream outcomes (source-backed finding added, duplicate avoided, accuracy correction, customer assessment updated, prospect validated but held/qualified, guide published with owner approval, enquiry generated) separately from the number of source files staged. Do not count queued jobs as conversions.

## Pilot batch
- R202 NSW club-operator research, 3 November — first-party role evidence and operator aliases; two Gate-A-supported historical contacts, **not Gate-B** and no sends.
- R201 NSW club-operator/dedup and existing-solar context — protects prior contacted clubs, warns against generic new-solar assumptions and duplicate club groups.
- National prospect delta 6 November 14:35 — 5 historical candidates, mostly `PROVISIONAL` or `NO_EMAIL_ELIGIBILITY`; none is send-ready by virtue of this source transfer.

## Limitations
The Worker has no direct, unmediated access to all ChatGPT Library source bytes. Only connected and authorised user/Work sessions can select, read and transfer actual original content. The archive will **not** self-import 3,053 original files merely because their filenames are catalogued. Bounded processing, original IDs, private snapshots and D1 readbacks provide a reproducible route without additional spend, duplicate CRMs or public changes.
