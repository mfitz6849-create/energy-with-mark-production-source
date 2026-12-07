# Stage 3A — synthetic-only internal follow-up action test (Preview)

The Stage 2 live Work report dated 28 October 2026 passed: 26 migrations,
authenticated four read-only synthetic GET routes, no activity side effects,
real-record denial, complete data preservation, and disabled both temporary
Preview flags again. See closed issue #112.

Stage 3A adds an independent opt-in Preview-only switch:
`EWM_PREVIEW_STAGE3_INTERNAL_FOLLOWUP=enabled`.

When enabled, the Pages Preview middleware permits **only PATCH
/api/crm/enquiries** with all and only four exact payload keys:
`enquiry_id`, `next_action`, `next_action_at`, `owner_note`.
The enquiry must be the already-retained fictional ID
`f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9` with the reserved
`@example.invalid` email, synthetic name, no phone/marketing consent,
and `FICTIONAL PREVIEW TEST - NO CONTACT` marker verified in D1.
The next action must begin `EWM FICTIONAL TEST -`, and the note must
equal `FICTIONAL PREVIEW TEST - INTERNAL FOLLOW-UP ONLY`.
The timestamp must be a valid UTC ISO due date. Same-origin and JSON
are required, and the underlying CRM handler separately enforces the
signed Cloudflare Access owner identity. No contact preference, customer
progress, AI consent, task-completion or other field can be updated.

This handler changes ONLY the fictional opportunity next action and writes
one internal owner_follow_up_updated activity event. It does not send an
email, SMS, Calendar invitation or any external provider request.
Do not interpret a saved next action as a scheduled external follow-up.

Before testing: verify the exact source deployment, Preview binding,
Stage 1/2 controls disabled, and counts (6 people, 6 opportunities,
6 enquiries, 2 bill documents/180 bytes, 11 baseline activity events).
Set the Stage 3A flag in **Preview only**, test one owner-authorised
internal action and verify CRM/Today and activity event, plus original
records unchanged. Test negative cases against real IDs, altered fields,
and provider endpoints. Reset flag to `disabled`, redeploy and verify
the next PATCH fails. Be aware historical Preview deployment snapshots can
retain earlier Preview variables; ensure temporary enabled deployments
are removed if still reachable. Production untouched. Never manually add
assessment consent or fabricate sent-confirmed evidence.

Assessment-report creation, proposal versioning and real follow-up delivery
remain out of scope; they will require independent synthetic-only plans.
