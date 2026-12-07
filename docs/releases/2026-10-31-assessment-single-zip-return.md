# Energy With Mark — one-file assessment return
Release: 31 October 2026, Australia/Melbourne

## Change
- The consented ChatGPT assessment instructions now request ONE downloadable ZIP, `EWM_Assessment_Return.zip`, with only the 3–5 page PDF draft (under 700 KB) and its exact JSON source/assumption manifest (under 40 KB). If ChatGPT cannot produce the ZIP, the original two-file method remains fully supported.
- The existing owner CRM upload selects either one ZIP or the original PDF+JSON pair. ZIP is unpacked locally in the browser; it is not uploaded to an untrusted extraction service.
- The ZIP reader rejects non-ZIP64 unsupported formats, encrypted entries, nested paths, extra files, duplicate types, oversized files, bad checksums, invalid PDF magic, unsupported compression and decompression bombs. Deflated archives depend on native browser support for `DecompressionStream('deflate-raw')`; if unsupported, the user can select PDF+JSON separately.
- The frontend retains a versioned, currently checked selection, guards race conditions and passes the individual PDF and JSON only to the *existing owner-protected assessment-report POST*.
- Existing server still verifies owner identity, same origin, customer AI-assisted preparation permission, matching current recorded handoff and evidence SHA, newer bill/reply changes, manifest quality and original PDF SHA before storing `owner_review`. No new approval, customer email, publishing action or database migration.
- This does NOT mean ChatGPT can generate or return finished customer files unattended. The owner still transfers a privacy-minimised brief and receives a real report from ChatGPT. Sending requires the existing separate one-decision approval and Lark provider readback.

## Evidence
- 21/21 targeted static/source safety checks passed; browser code parsed; HTML structure balanced.
- Direct in-memory stored ZIP tests passed for one valid package and rejected CRC damage, incorrect file count and corrupt local headers.
- Node regression tests cover stored and (when supported) raw-deflated ZIP, invalid paths, duplicate types, corrupt checksums, oversize and encrypted archives, as well as current two-file compatibility. They have been committed; native execution must not be claimed without an actual runner.
- Signed-in owner production UI, full source-to-report customer flow, and report delivery are still unverified.

## Acceptance
1. Cloudflare Pages and Worker build for the exact release commit must succeed.
2. In the owner's signed-in Production CRM, test with a legitimate consented customer and a true returned PDF+matching manifest; ensure ZIP upload saves `owner_review`, and wrong source/revoked consent is held.
3. Independently verify a later real customer owner approval, Lark Sent and follow-up before marking In Use / Operational.
