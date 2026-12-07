# Energy With Mark — Historical research archive and Business Manager follow-through
13 November 2026 | Live-branch release record | Owner-only changes

## Preserved originals
- Original V5/V7 recovery ZIP retained in the existing private R2 bucket at `owner/business-manager/research-archive/v5-v7-original-recovery-2026-10-20.zip`. Exact downloaded SHA-256 matched the uploaded source: `FA9B4199A2B5B4C6C5E2A97E898A75E1CCEF5B4DC8DC6CAF2784DD5F9A6E2B92`.
- The historical V5 corpus already contains 900 editorial/research prompts, not verified facts; original 24 source register references and 20 proposed second-stage topics remain historical.
- The Library research metadata inventory contains 3,053 unique file IDs and paths, across 9 government/industry intelligence candidates, 1,544 prospect-research evidence files, 181 historical research notes, and 1,319 other research source files. It was uploaded to the same existing R2 bucket at `owner/knowledge-hub/archive/research-source-inventory-2026-11-13.json` and read back with exact SHA-256 match: `66F06153E30E9B516217C7487533CC81F191F2B454D3150D0D2321E628789089`.
- This is a catalogue of *source references*. Individual source-file content, current public evidence, contact eligibility and CRM intake are not implicitly verified or imported. A unique path is not proof of unique research content.

## Owner workflow
- Add owner-authenticated and private archive source lookup and recovery download to existing CRM Library. Do not duplicate the Knowledge Hub, CRM or V5 historical search.
- Add the verified native Business Manager summary to existing My Business screen; show campaign research-release supply separately from sends and actual customer outcomes.
- Native Business Manager maintains at most one stable internal research-supply follow-through job per active campaign; no new task schedule, customer send, external publication or delegated email permission.
- Preserve the current source/role evidence gates, contact suppression, sender warm-up policy and existing campaign directions; no relaxation of current prospect approval criteria.

## Production checks at source release
- New/related focused Node regression suite: 38 passed, 0 failed.
- Cloudflare Pages Functions compilation: passed (Wrangler 4.92.0).
- Existing scheduled Worker dry-run compilation: passed (Wrangler 4.92.0), original DB, R2 and cron bindings maintained.
- Remote D1 read-only sample before release: 619 distinct national research IDs; one source-linked intelligence finding; legacy held intake receipts stay held. Neither count implies all sources are fully ingested.
- A wider legacy test selection includes known old assumptions about superseded CRM controls; these must not be used to restore obsolete interfaces or relax safeguards. Source-only compilation and targeted tests do not certify live deployment.

## Still to verify after release
- Actual production Pages commit and owner-authenticated CRM Library search, recovery download and My Business display.
- Production Worker deployment/version, native manager follow-through job in live D1 and per-campaign source count readbacks.
- One original source-backed historical research item completing fresh verification and existing guarded Knowledge Hub intake with a live source/receipt and internal specialist job. No bulk import, automatic qualification or customer email approval.

## 13 November post-release corrections
- Live 08:30 Melbourne Business Manager run completed and created exactly two stable internal prospect-supply follow-through jobs; both campaigns had two newly release-matched drafts against ten each. General had 146 release-matched unsent reserve drafts, while Game On had just two. These are `potential` candidates; at-send eligibility and the existing warm-up policy still apply.
- Correct the My Business source-linked finding count to include ONLY `intel-%` verified-official-excerpt records, not four separate seed/other Knowledge Hub rows.
- When both campaigns have the same daily new-supply shortfall, prioritise the campaign with the smaller eligible unsent reserve. That is Game On for this observed run.
- The private three-finding historical package was received by Lark/D1 as `knowledge_hub/held/requires_normal_workflow_validation` after the daily manager step. To prevent a full-day gap, source-check eligible held intelligence after the EXISTING internal mail staging step in the existing 15-minute Worker. This invokes only the pre-existing official-page excerpt validation, duplicate gate, `needs_review` intake and internal specialist assignment. No new cron, extra mailing allowance, customer send or publishing authorisation.
- Final acceptance requires actual Production source-linked finding IDs, new guarded specialist jobs and receipt state readback; a queued held receipt or a successful compile is not ingestion.

## Official source body limit — intake preflight
- On 13 November, the actual official business.gov.au HTML pages read 343,927 bytes (Tasmania PowerSmart), 344,890 bytes (WA Carbon Innovation) and 414,939 bytes (Stronger Communities Round 10). All three URLs satisfied the existing government-host allowlist and all three exact excerpt strings matched the original HTML through the existing source-matching function.
- Increased the verifier's bounded response ceiling from 400,000 to 512,000 bytes: enough for the observed 414,939-byte official page, still fail-closed for oversized responses and redirects. New regression tests require acceptance of a 415 KB matching page and rejection above 512 KB. No grant eligibility, outreach permission, customer claim or publication is inferred.
