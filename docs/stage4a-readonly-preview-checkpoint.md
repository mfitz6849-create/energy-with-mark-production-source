# Stage 4A Preview read-only acceptance checkpoint — 28 October 2026

The business owner showed Cloudflare Pages Settings **Preview** (not Production), with the isolated DB marker UUID `8ba3fbec-45bf-4944-be51-ad9df301dd1d`, and `EWM_PREVIEW_STAGE2_READS=enabled` visible. Fictional intake and Stage 3A/3B/3C test switches still show `disabled`. The owner did not authorize any real provider sends or Production change.

This documentation-only commit triggers a fresh deployment of the current `integration/one-system-20261028` branch with the selected Preview environment variables. There is **no modification to application code, migration ledger, database records or Production branch**.

[Stage 4A acceptance issue](https://github.com/mfitz6849-create/energy-with-mark-rebuild/issues/117) authorizes **GET only** on these owner-Cloudflare-Access-protected paths, strictly for retained fictional enquiry `027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224`:

- `/api/crm/proposal-readiness?enquiry=027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224`
- `/api/crm/proposal-lifecycle?enquiry=027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224`

Expect **not ready** due to lack of independently sent-confirmed assessment, customer formal-proposal authority, and complete evidence. A passed check is an accurate blocked state. Do not generate fake Lark Sent-folder receipts, OpenSolar project/version, customer consent, or any proposal POST.

After observing both results, immediately turn **only** `EWM_PREVIEW_STAGE2_READS` back to `disabled` in **Preview**, trigger another deployment of the integration branch, verify owner-protected GET denial, and retire the temporary enabled atomic Preview deployment. Leave the latest disabled Preview and all Production deployments untouched.

## 28 October 2026 — Stage 4A completed; Preview read gate disabled

Owner-authenticated live Preview GETs returned truthful negative results for
fictional enquiry `027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224`:

- `/api/crm/proposal-readiness?enquiry=...`: one linked property, no current
  sent-confirmed assessment, no customer proposal direction, no bill or relevant
  evidence. Readiness `needs_photos_or_evidence`; reason
  `current_assessment_not_sent_confirmed`.
- `/api/crm/proposal-lifecycle?enquiry=...`: the same not-ready state;
  `lifecycle:[]`, `sent_messages:[]`, `proposal_thread_replies:[]`.
  The displayed `contact_permitted:true` belongs only to a synthetic test
  record and does not justify customer contact.
- A query with an extra `utm_source` parameter was correctly denied by
  the Preview policy; the same canonical single-parameter GET passed after
  entering its exact URL. No API security rule was weakened.

The owner then showed actual **Cloudflare Pages Settings → Preview** with
`EWM_PREVIEW_STAGE2_READS=disabled`; fictional intake, Stage 3A, 3B and
3C switches remain `disabled`. The isolated Preview D1 identifier remains
`8ba3fbec-45bf-4944-be51-ad9df301dd1d`. This screenshot confirms
the setting value, not yet the running deployment.

This documentation-only commit triggers a new integration-branch Preview
deployment to apply the disabled settings. It changes no runtime application
code, customer record, migration, Worker configuration or Production source.
After Cloudflare Pages Preview deploy succeeds, owner must confirm the
original fictional proposal-readiness GET is denied (`HTTP 423`), and the
temporary Stage4A-enabled atomic deployment `582a1d62-71cf-456e-a268-7b504ef77ee6`
is removed if still accessible. Never remove the new disabled deployment,
the earlier disabled backups, or Production.

**Scope:** Stage 4A has passed read-only negative-readiness acceptance, but
has not tested real proposal generation, sending or OpenSolar lifecycle.
