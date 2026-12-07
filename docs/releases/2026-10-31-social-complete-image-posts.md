# Energy With Mark — one complete normal social post package to one owner review

Release: 31 October 2026, Australia/Melbourne.

## Owner experience
- The existing Social Media → Review Posts screen has an OPTIONAL **Bring in a finished photo or infographic post** control. Select one completed source-backed Studio JSON package (≤22 KB), press **Prepare this complete post for my review**, then see the exact finished image and different Facebook/Instagram/TikTok captions alongside the existing one-click final approval.
- The existing final owner approve action is still ONE decision, not repeated per platform. Importing only creates a `pending_owner_approval` batch and never approves, schedules or publishes a post. Original Social Media and video approval tools remain available.
- The production agent, not the owner, must create the JSON package using `docs/social/complete-image-post-package-v1.md` and real current source records. The owner should never type raw JSON, source hashes or destination IDs.

## Production safeguards
- New owner-authenticated, same-origin `prepare_complete_image_post` action on the EXISTING `/api/crm/social-workspace` endpoint uses the existing bounded JSON reader. It accepts only a known current Studio artwork source with one unique source SHA, confirms HELD original R2 metadata, reads and rehashes original PNG/JPEG image bytes and verifies the canonical owner-approval-gated media reference.
- Independently checks the real current dated research URLs/claims, material caveats, actual rights provenance note, recent (≤15-day) brand/approved-logo QA note, supported platform destinations, distinct platform captions, complete alt text, permitted hashtags and future suggested publishing times. No invented price/savings, customer data, rights or platform schedule is added.
- Derives the exact account destinations, original artwork URL, caption SHA, immutable per-platform item hash and action key. A deterministic package ID blocks exact duplicate import. D1 `batch()` writes the creative, individual platform versions and ONE exact pending review manifest atomically; invalid input leaves no partial business records.
- Reuses `validateCreative`, `validateVariant`, `verifySocialPostMedia`, `createImmutableManifest`, `verifyManifestForOwnerReview` and `evaluateSocialWorkOrderFreshness`. Source or image changes fail closed. No migration or paid service.
- The existing final approval can make the specifically approved image publicly accessible for later provider fetch, but never schedules/publishes it. Public Cloudflare Access policy and Metricool fetch still need to be verified.

## Evidence and current known provider status
- Five source-backed regression test groups were actually executed in source-review tooling and passed: valid two-platform package, provenance/rights/freshness holds, duplicate/bad media holds, atomic pending approval rules, and owner file UI with no provider action.
- 20 targeted source safety checks, two browser-script parser checks and HTML tag balance passed.
- Metricool connected brand settings show Facebook, Instagram, TikTok and YouTube accounts. The Metricool calendar readback for 31 October–30 November 2026 returned only the existing Solar Cleaning Facebook reel marked PUBLISHED on 31 October; no newly scheduled ordinary image/graphic post was observed.
- Cloudflare build and owner-authenticated real-post acceptance need their own evidence after merging. No post was approved or scheduled by preparing the feature.

## Explicit remaining stages
1. Social Asset Production agent creates a real finished image plus the valid, evidence-backed JSON package in ChatGPT Library.
2. Original image bytes are verifiably in the private R2 store; no fully unattended ChatGPT Library → Cloudflare transfer is connected.
3. CRM imports ONE complete package and presents complete artwork/captions for ONE final owner approval.
4. Independently test Cloudflare Access provider fetching approved-only image URL and a real approved work order scheduled through Metricool with exact provider ID/receipt.
5. True multi-image carousels require a distinct multi-asset data model and provider workflow. A single image is not a genuine carousel.

Never label the whole workflow In Use or Operational solely from GitHub/Cloudflare build results.
