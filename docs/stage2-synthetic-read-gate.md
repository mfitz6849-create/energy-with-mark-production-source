# Stage 2: synthetic-only read endpoints in Cloudflare Pages Preview

Stage 1 live acceptance was reported 28 Oct 2026 for integration commit
`43e8f8886e6d771f5f142b7a1b8c003e1b59a8db`. It confirmed a fictional
enquiry in CRM/Today, with customer actions still denied and intake closed.

This change adds an opt-in, **Preview-only** flag
`EWM_PREVIEW_STAGE2_READS=enabled`. It permits four GET-only local
CRM endpoints for precisely one authorised synthetic enquiry ID:
`/api/crm/assessment-brief?enquiry=...` (never `handoff=chatgpt`),
`/api/crm/assessment-report?enquiry_id=...` (list only),
`/api/crm/proposal-readiness?enquiry=...`, and
`/api/crm/proposal-lifecycle?enquiry=...`.
The exact ID must match an existing D1 enquiry marked with synthetic
`EWM FICTIONAL TEST` name, reserved `ewm-fictional-...@example.invalid`
email, no phone, no marketing consent, and the exact no-contact marker
in its stored message. Query strings must have one recognised parameter.

All source handlers separately enforce the signed owner Cloudflare Access
identity; this Preview policy adds restrictions, never substitutes auth.
The assessment brief is allowed only in ordinary read-only mode;
`handoff=chatgpt` is excluded because it records audit events and needs
explicit AI consent. Proposal, report and assessment POST routes remain
denied, as do Lark/Calendar/social and other external actions.
No customer data, migrations, production assets or tokens changed here.

Owner/Work can enable the flag in **Preview only** after reviewing the
safe synthetic record and Access session. Keep it disabled at other
times. Stage 2 acceptance requires authenticated live GET responses,
confirmation that real enquiry IDs fail closed, no new activity events,
and before/after preservation counts (6 contacts, 6 opportunities,
2 bill documents, 180 bytes) unchanged.
