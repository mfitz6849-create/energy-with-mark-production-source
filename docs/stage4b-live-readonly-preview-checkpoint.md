# Stage 4B — owner-guided proposal workspace Preview read-only acceptance (28 October 2026)

## Owner-confirmed configuration

Cloudflare Pages project `energy-with-mark-business`, **Settings → Preview only**:
- `EWM_PREVIEW_STAGE2_READS=enabled` (owner screenshot)
- Preview database ID `8ba3fbec-45bf-4944-be51-ad9df301dd1d`
- `EWM_PREVIEW_FICTIONAL_INTAKE=disabled`
- Stage 3B / Stage 3C / Stage 3 internal follow-up switches remain `disabled`
- Production settings, source branch, database and deployment must remain untouched.

This is a documentation-only commit to trigger a fresh Cloudflare integration Preview build with updated Preview-only settings. The commit does not change the application, authorise any provider calls, create a proposal, apply migrations or modify D1.

## Exact live browser check

Use the user's existing authenticated Cloudflare Access owner session, navigating directly (paste, not a link that appends `utm_source`) to:

`https://integration-one-system-20261.energy-with-mark-business.pages.dev/crm/proposals/?enquiry=027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224`

The general `proposal-candidates` list is deliberately denied in Preview; the direct-enquiry UI must nonetheless select only the given fictional ID and use the two existing owner-authenticated, synthetic-only GETs. Check that the new internal note panel is visible, with `Create internal preparation note` enabled after a successful readiness read.

Click **Create internal preparation note**, capture the result:
- Internal-only marker, NOT A PROPOSAL / NOT FOR CUSTOMER DELIVERY.
- `needs_photos_or_evidence`, `current_assessment_not_sent_confirmed`.
- No actual bill document, customer proposal direction or sent-confirmed assessment; checklist lists missing records.
- No OpenSolar handoff or provider action. All mutation/approval/delivery buttons disabled in Preview.

Stop and report errors without weakening middleware or revealing any real customer data.

## Closure

After screenshot acceptance, change only `EWM_PREVIEW_STAGE2_READS` to `disabled` in **Preview** settings. Trigger another documentation-only integration Preview build, then confirm the exact fictional readiness GET returns `preview_action_not_authorized`. Remove *only* the temporary Stage 4B enabled atomic Preview deployment from Cloudflare deployment history after confirming the new disabled Preview works. Retain Production and other disabled Preview deployments.

This stage does **not** prove real OpenSolar creation, customer permission, delivery, technical equipment sizing, finance, installer handover or full Production readiness. GitHub Actions checks still fail separately from Cloudflare builds.

## 28 October 2026 — Actual owner CRM note passed; temporary Preview reads now disabled

The owner opened the signed-in `/crm/proposals/?enquiry=027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224` in integration Preview and clicked **Create internal preparation note**. Screenshot verified: "Internal missing-evidence note ready. Formal proposal remains blocked; nothing was sent." The generated note displayed the exact fictional enquiry, `needs_photos_or_evidence`, `current_assessment_not_sent_confirmed`, missing customer direction, one linked property, and prominent NOT A PROPOSAL / NOT FOR CUSTOMER DELIVERY labels.

Next owner screenshot showed **Pages Settings → Preview** setting `EWM_PREVIEW_STAGE2_READS=disabled` again; fictional intake and other temporary testing flags remained `disabled`; isolated Preview D1 ID remained `8ba3fbec-45bf-4944-be51-ad9df301dd1d`. This proves the requested configuration, not yet the running deployment's denial.

This documentation-only commit triggers Cloudflare's integration-branch Preview rebuild to take up the disabled flag. It does not change runtime application logic, D1, customer data, permissions, secrets, external services, or Production.

**Closure gate:** after successful Pages and Worker builds, open the exact owner-signed `/api/crm/proposal-readiness?enquiry=027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224` (paste the URL to avoid `utm_source`). Expect `preview_action_not_authorized`. Then delete only the temporarily enabled atomic Preview deployment `8910dcba-f00c-4776-b011-815d74388f77`; retain the newly-disabled integration Preview and Production. Close Stage 4B **only for internal proposal-note acceptance**, keeping genuine OpenSolar design/save, Lark delivery and release blockers open separately.
