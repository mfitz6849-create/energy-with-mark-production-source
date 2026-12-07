# Energy With Mark Social Media — Final Video Release Preflight

Release prepared 31 October 2026, Australia/Melbourne.

## Implemented
- Added `/api/crm/video-release-readiness`, a read-only Cloudflare Access-protected Production endpoint, with no posting/scheduling changes.
- Within Social Media → Review posts, added `Final checks before posting`, checking the exact hosted video digest and the recorded video/caption decisions.
- Sources include four original Studio provenance files, owner-approved video visual standard v2, the authoritative `Brand_Guidelines.pdf`, and published Australian Government guidance for controlled load, time-of-use, solar design and dairy energy use.
- EWM_VIDEO_092 is explicitly HELD: its final logo uses an historic EW/orbit concept-board crop inconsistent with the owner-approved EWM monogram. The existing hourly video-production agent has been instructed to render a new corrected R2 version with new QA/source digest; previous approvals do not apply automatically.
- EWM_VIDEO_089_R2, 090_R2, 091_R2 require confirmation of the source logo against the master SVG and original asset-rights records before public release.

## Protection and verification
- No rights clearance is inferred from provenance alone; no public video URL, social batch, customer record, Metricool schedule or provider publish request is created.
- Exact review readback uses original SHA-256, stored hosted-media metadata, current source selection and matching caption text hash; stale versions and known visual holds remain disqualified.
- 16/16 targeted read-only/static checks passed in source review, plus frontend JavaScript syntax evaluation. Native runner and authenticated live readback still required before operational acceptance.
- Production must be confirmed from the Cloudflare Pages build of this exact commit; a preview success alone is insufficient.
