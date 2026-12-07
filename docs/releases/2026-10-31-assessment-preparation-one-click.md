# Energy With Mark — Assessment preparation: one-action handoff and paired return
Date: 31 October 2026, Australia/Melbourne.

## Production owner workflow
- After recorded customer permission for AI-assisted assessment and other source safeguards, the owner can press ONE button to fetch the existing de-identified protected assessment handoff, construct the full ChatGPT instructions and attempt clipboard copying.
- Browser clipboard success is checked. If the browser blocks it, the instructions are selected for manual Ctrl+C; no false success.
- The old source handoff detail stays available inside an optional disclosure. The instructions open ChatGPT by ordinary user-initiated navigation; the CRM NEVER posts customer data to ChatGPT.
- Returning an assessment uses one file picker for precisely two files: the finished PDF and source/assumption JSON. Format and size are checked before upload; the PDF magic and current-tab prepared handoff are checked when available. The existing owner-protected endpoint still validates exact handoff, current permissions, PDF integrity and report completeness.
- Files save for owner_review ONLY. They do not approve, queue or deliver a customer assessment. Existing one-decision report owner approval and verified delivery checks are retained.

## Testing and limitations
- 16/16 targeted source and safety checks, JS parsing for CRM + file-pair helper, five file-pair behaviour cases passed. A four-part regression test has been added.
- Native tests, signed-in Production browser acceptance, real customer report return, Lark Sent confirmation and operational repeatability are NOT verified by this release.
- This is NOT unattended AI report generation; the current zero-cost system does not have an approved authenticated direct ChatGPT PDF generation-and-return integration. Do not claim otherwise. The user still reviews the de-identified brief before external use, moves the text into ChatGPT, receives real generated files and returns them to the CRM.
- No new API subscription, paid service, DB migration, email, customer data mutation or contact initiated.

## Next work
- Determine whether an explicitly owner-permissioned, no-extra-cost connected report generation service exists with structured final PDF + manifest and verified import; until then avoid invented data and keep current clear owner-mediated bridge. Validate live browser.
