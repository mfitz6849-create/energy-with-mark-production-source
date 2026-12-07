# Energy With Mark — Assessments one-owner-decision release
Date: Saturday 31 October 2026 Australia/Melbourne.

## Implemented in the current Production source
- The returned report review now displays the three key answer fields and any quality warnings first. They remain manifest-derived, not independently verified PDF findings.
- Prominent link to the exact saved assessment PDF; editable covering email with a single **Approve PDF and email · schedule delivery** button.
- Supporting assumptions, calculations, options, original technical manifest, revision, hold, reject and resume controls remain in optional detail panels.
- The existing /api/crm/assessment-approve endpoint is the only approval authority. It independently checks current enquiry/contact permission, customer AI-assisted assessment sharing preference, original PDF/source SHA, report manifest and size, non-fictional source, changed bills, customer replies, current owner review hold, Lark mailbox and exact email. The queue is not actual delivery.
- Existing 20-minute minimum delay, provider Sent-folder verification and follow-up continue unchanged. This release did not send an email or create/approve reports.

## Checks
- 19/19 targeted source and safety checks; JS syntax parse; HTML tag balance and critical IDs passed.
- A regression test is included in .github/tests/assessment-one-decision-owner-review.test.mjs; native execution and signed-in owner acceptance remain to be verified.
- No database migration, new paid service, changes to customer permission or emails sent.

## Next milestone
- Confirm live production build, then have one real eligible customer report flow through its PDF and cover decision, Lark Sent receipt, and follow-up without duplicate owner intervention. Only then move readiness from Ready to In Use and repeatably Operational.
