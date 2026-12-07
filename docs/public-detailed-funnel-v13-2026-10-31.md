# Production v13 — Detailed Calculator role and lead-funnel consolidation
Date: 31 October 2026. Based on owner-approved expert review.

Decision: retain the separate, public /calculator/ for customers who expressly want a deeper review, but do NOT make it part of the required lead journey. The 60-Second Check and dedicated /free-assessment/ stay primary. Avoid a second customer enquiry form.

Delivered: calculator intro explains supported residential indicative results vs commercial/farm/club bill-only baselines; adds free-assessment CTA above the optional calculator; replaces duplicate assessment form after calculations with the same standard consented Free Assessment page and an optional ask-question route; retains SunSPOT under disclosure; adds responsive brand-consistent CSS.

On an intentional click, the calculator stores only currently entered energy fields in same-tab sessionStorage for the standard enquiry form. No contact details, uploaded files or CRM POST occur. The standard form remains in charge of consent, CRM reference and secure bill upload. The intake now selects data strictly by explicitly chosen from=quick or from=detailed query, avoiding older calculator data overriding a new quick check. No production data migration.

Intentionally preserved: existing detailed computation API /api/detailed-estimate, commercial limited-result safeguards, opt-in advanced monthly and interval inputs, results, PDF creation, original quick-check calculator and CRM backend. Dormant legacy assessment handler code in calculator.js remains unreachable because its HTML form was removed, pending a separately tested safe cleanup; it does not send requests without a form and user submission.

Acceptance: branch commit and Cloudflare Pages build do not themselves establish live behaviour. Check production /calculator/ with direct and completed estimate flows, responsive display, data carry-forward and required consent; do not create fake customer records or send emails. Full test suite run and real eligible customer flow required for In Use / Operational.
