# Premium Free Assessment journey v12 — 31 October 2026

Owner approved moving the full public enquiry form off the homepage to reduce clutter and present a friendly personal service rather than a long administrative panel.

## Implementation
- Canonical /free-assessment/ page provides the same exact original consent-based HTML form (16 existing field names; all IDs and options preserved), with a genuine portrait, a simple three-step explanation and matching premium navy/gold/lime styling. Includes the existing enquiry script, reference confirmation, CRM /api/enquiries and secure bill-upload handoff.
- Homepage replaces the original full form with a compact "Let's talk" invitation and two clear routes: free assessment or ask a question. Its legacy #enquire anchor remains so bookmarks do not fail.
- Public headers and customer CTAs now link directly to /free-assessment/, including About, Knowledge Hub, bill guide, business guide and detailed calculator.
- Quick-check result links preserve /free-assessment/?from=quick&request=assessment#enquire and /free-assessment/?from=quick#enquire so same-origin sessionStorage handoff survives. Detailed calculator keeps /free-assessment/?from=detailed&next=contact#enquire.
- Older external links /?request=assessment#enquire, /?from=quick#enquire and /?from=detailed&next=contact#enquire redirect client-side on homepage via existing site.js, preserving query and moving to new form. Ordinary /#enquire opens the compact CTA.
- No public billing documents collected on this page; existing reference-based secure upload remains after the submitted enquiry. No changes to backend, CRM API, D1, scheduled Workers or mailing systems.
- Added the canonical page to sitemap; matched responsive design and social footer; updated source-level regression tests.

## Verification boundary
Source checks and Cloudflare Pages deployment must be verified separately from live form submission. Do not insert a fictitious real customer or send an unauthorised email to test Production. Validate one genuine, fully consented enquiry with owner oversight to earn In Use. Operational requires continued verified CRM arrival, secure bill uploads and business follow-ups.
