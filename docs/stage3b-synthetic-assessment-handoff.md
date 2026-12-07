# Stage 3B — controlled synthetic assessment intake and handoff

This is **not** assessment report creation, review, AI generation, approval,
delivery or a real customer consent claim. This is a staged functional test
for the legitimate enquiry → consent record → internal draft-handoff creation
path using a NEW totally fictional fixture.

Stage 3A live acceptance is complete per Work's owner-provided report:
final deployed commit e2e93907d5f24169838fee9db94e9532b55ef6c2;
the current retained synthetic fixture is NO-AI-consent and must not change.

The switch `EWM_PREVIEW_STAGE3B_ASSESSMENT=enabled` is default-off, permitted
only in Cloudflare Pages **Preview**. It opens exactly:
1. One fixed fictional POST `/api/enquiries` with
   `submission_id=6ea70b37-d96a-4e8a-95bc-6b84322fd32e`,
   name `EWM FICTIONAL TEST ASSESSMENT`,
   email `ewm-fictional-assessment-stage3b@example.invalid`,
   interest `Free personal energy assessment`, farm test property,
   `FICTIONAL PREVIEW TEST - NO CONTACT`, no phone/address/bill,
   marketing=no, and **explicit opt-in** `assessment_ai_handoff_consent=yes`
   submitted through the normal fictional website intake path. This is
   consent by a fictional test subject only, never authority to contact
   anyone or evidence of real consumer consent.
2. One owner-authenticated GET
   `/api/crm/assessment-brief?enquiry=NEW_FAKE_ID&handoff=chatgpt`
   after the middleware verifies the specific fictional record AND
   the normal scope/version/recorded-time consent event. The existing
   owner handler independently validates signed Cloudflare Access,
   current consent, and prepares a minimised JSON handoff plus an
   internal audit event. It does **not** submit the handoff to an
   external AI provider or send customer communications.

The original Stage 1 fictional fixture's no-AI-consent remains unchanged.
Other users/enquiries, incorrect consent, missing/extra query params,
other form fields, all report POST/review/approval, proposal actions,
Lark/Calendar/OpenSolar/social endpoints, and arbitrary writes are denied.

Operator verification required:
- Confirm exact Cloudflare Pages and Worker build success on the deployed
  Stage 3B source; Preview binding/marker/26 migrations and owner Access.
- Take full before-snapshots of original 6 people/opportunities/enquiries,
  2 bills and 180 bytes, 12 activity events and zero assessment reports,
  and confirm prior stage flags remain disabled.
- Enable only `EWM_PREVIEW_STAGE3B_ASSESSMENT` in Preview. Post only the
  fixed synthetic intake once through an authorised same-origin context.
  Verify a new fictional enquiry, normal service response consent and
  scoped synthetic-only AI handoff opt-in audit; no communication.
- Fetch the consented draft-handoff JSON once through owner Access,
  verify payload/integrity, absence of source bill facts and absence of
  any external request; verify exactly one handoff-prepared audit event.
  Do not interpret this as generated report, AI output or sent assessment.
- Test the original fake without handoff consent remains blocked; real
  IDs and mutation/provider endpoints blocked. Data preservation.
- Disable the new Preview flag, redeploy, confirm both operations denied;
  remove any reachable temporary enabled Preview deployment snapshots.
- Document actual live HTTP status, evidence, D1 before/after counts,
  and any defects. Never fabricate delivery receipts, bill evidence or
  owner approval. No Production changes or migrations.

The source/test commit alone proves neither an actual human consent
decision nor live workflow success; functional acceptance must be
performed separately against the isolated Preview.
