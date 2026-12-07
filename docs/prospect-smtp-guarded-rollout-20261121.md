# Prospecting SMTP replacement — guarded rollout (21 Nov 2026)

## Purpose

Keep the **single existing Production CRM/Outbox**, campaign directions, delivery ledger, unsubscribe/suppression logic, automatic Melbourne-day allowance, and existing 15-minute Worker. Avoid the exhausted **Lark developer API** for routine prospect sends by using Lark's third-party **SMTP 465 (implicit TLS)** and **IMAP 993 (implicit TLS)**.

This change does not create a second CRM, customer contact database, schedule, or external subscription. Historical research, prospects, drafts, attempts and delivery receipts are retained.

## Strict activation conditions

The new route is **OFF** by default. It requires all of the following in the **existing** Production Worker:

- `ACQUISITION_OUTREACH_ENABLED=true` (existing global switch)
- `EWM_OUTREACH_TRANSPORT=smtp` (selects exactly one automatic sender)
- `EWM_SMTP_SEND_RELEASE=owner_verified` (separate explicit release after internal acceptance)
- Secret `EWM_LARK_MAIL_CLIENT_PASSWORD` configured securely for the Lark business mailbox

Do **not** put the Lark mail-client password in GitHub, D1, a chat message, an env var tracked in source control, or a log. It is **not** the `LARK_APP_SECRET`. Create and manage it through Lark's approved third-party mail-client setup and Cloudflare Worker secret settings.

The 21 Nov inventory found only `LARK_APP_SECRET` in the Worker secret list; the required mail-client secret was not configured.

## Production preflight — required before release

1. Confirm the currently deployed release fingerprint and Production D1 migration history. Migration **0037** was verified applied and its five indexes were present on 21 Nov, in read-only checks.
2. Confirm the new secret is present **by name only**, and use a non-sending TLS/authentication test for IMAP and SMTP. No credential values may appear in tool output.
3. Run a read-only IMAP mailbox inventory and verify **all** selectable folders (INBOX, Sent, Archive, etc.) can be searched without changing Seen flags. Any missing or unsupported folder must block sending.
4. Confirm actual duplicate reservations, prior correspondence and active suppression all fail closed. Confirm legacy API and manual webmail cannot send the same reserved draft twice.
5. Use a single **specifically approved internal test recipient** and reviewed message (not a customer) to prove SMTP submission, message-ID correlation, Sent/recipient readback and CRM classification. SMTP `250` means *provider accepted*, **not delivered or opened**.
6. Validate inbound replies, opt-outs, bounces and suppression reconciliation into CRM before turning on unattended outbound SMTP. The current new IMAP component searches correspondence before sending; it **does not yet replace full inbound-message synchronization**.
7. Only after steps 1–6 pass: separately set `EWM_OUTREACH_TRANSPORT=smtp` and the explicit `EWM_SMTP_SEND_RELEASE=owner_verified` gate. Confirm scheduled runs show one sender, an accurate Melbourne daily count, no duplicate attempts, and correct General Business versus Game On campaign copy.

## No additional Lark API usage for SMTP sending

When enabled, the new SMTP prospect sender runs once from the **existing** Cron, even when the developer API reports quota backoff. The rest of the existing Worker (customer correspondence, assessments, media) keeps its separate current behavior; SMTP does **not** bypass their permissions or promote unapproved research.

Before every SMTP attempt, the sender checks current IMAP FROM/TO/CC/BCC history across selectable folders. A prior message, missing folder, timeout, authentication failure or unreadable search blocks sending. The sender writes its claim into `acquisition_outreach_deliveries`, shared with the manual fallback, using the existing draft idempotency key and daily cap.

A failure after SMTP DATA begins is **uncertain** and must never be retried automatically. A successful SMTP reply is recorded only as provider acceptance.

## Rollback

- Clear `EWM_SMTP_SEND_RELEASE` (immediate SMTP stop) or set `EWM_OUTREACH_TRANSPORT=lark_api` to restore the previous automatic route. Lark API quota problems can still block that previous route.
- Keep all existing delivery/uncertainty rows and do not reset send counts.
- Keep the manual Lark webmail fallback available with its existing reservation and Sent confirmation controls.
- Do not delete the SMTP secret or remove code as part of an emergency rollback until the source of any uncertain attempt is reconciled.

## Current status

Code and mocked tests are in the guarded PR. **No live SMTP/IMAP authentication, internal acceptance, inbox reconciliation or customer send has been certified. The new route must remain OFF.**
