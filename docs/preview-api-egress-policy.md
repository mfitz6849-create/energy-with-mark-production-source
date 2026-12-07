# Isolated Preview API policy — no real customers, no external actions

Even if the Preview D1 identity and all 26 migrations have been verified, the
new `functions/api/_middleware.js` refuses **all unreviewed API operations**.

Permitted Preview operations after successful isolation verification:
- GET structural /api/health and selected authenticated, read-only owner CRM
  views: enquiries, Today summary, unavailable periods, anonymous activity
- POST calculation-only /api/solar-estimate and /api/detailed-estimate (these do
  not create CRM records or send customer communications)
- Optional POST /api/enquiries **only** after an authorised owner separately
  sets Preview-only `EWM_PREVIEW_FICTIONAL_INTAKE=enabled`. It accepts only
  clearly artificial enquiry data: name begins `EWM FICTIONAL TEST`, address
  fields empty, reserved `ewm-fictional-...@example.invalid` email, no phone,
  no marketing or AI permissions, and the exact marker
  `FICTIONAL PREVIEW TEST - NO CONTACT`. The middleware refuses unknown
  fields, personal calculator snapshots, other contacts and unsupported forms.

All Lark Mail and Google Calendar endpoints, owner modifications, proposal
sends, social, acquisition outreach and unreviewed APIs are denied (HTTP 423)
in Preview, including GET routes that could initiate OAuth or provider calls.

This is deliberately more restrictive than Production. It keeps Preview
workflows isolated while we verify customer lifecycle routes one by one.
It does NOT enable complete fictional end-to-end acceptance testing yet.

The Preview-only feature flag must **not** be set until an authorised owner
has separately inspected the Cloudflare Preview D1 binding, identity marker
and 26 migrations. Never enable the flag on Production. No changes to live
Cloudflare variables or customer data were made by this source commit.
