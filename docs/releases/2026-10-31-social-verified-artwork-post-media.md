# Energy With Mark — verified artwork-to-social-review media bridge

Date: 31 October 2026 (Australia/Melbourne).

## Why this is needed
The prior Social Media artwork intake stores exact original Studio PNG/JPEG bytes as private HELD objects in Cloudflare R2. The existing Social Workspace requires a verifiable business-hosted image URL even to save a platform version. A HELD image cannot be reached anonymously, and publishing it before approval would undermine media and rights controls. This change bridges that lifecycle without adding an owner approval.

## Implemented
- Canonical exact media reference `https://energywithmark.com.au/api/social-post-media/{sha256}.{png|jpg}`. This is NOT a publicly accessible image link before final social batch approval.
- `functions/studio-social-media-bridge.mjs` checks this strict URL, expected digest and media type; uses existing private EWM_MEDIA R2 binding to read and hash the actual original image for saved platform versions and immutable batch review. External hosted-media verification retains the original `verifyHostedAsset` behaviour.
- `/api/crm/social-workspace` uses that verifier at every existing asset check, including save_variant, pending exact-batch preparation, pending owner approval and approved work-order inspection. No bypass of the exact-destination, current dated sources, media rights and alt-text fields, immutable manifest hashes, expiry or anti-duplicate logic.
- Owner Review Posts safely renders an authenticated `/api/crm/artwork-preview/{sha256}.{png|jpg}` for still-held canonical media. A private preview being visible is NOT final owner approval or public file delivery.
- The new public `/api/social-post-media/{sha256}.{png|jpg}` endpoint checks the production host, approved social batch statuses, exact manifest SHA, individual item SHA, action key, exact URL and source digest before reading R2, verifying content metadata, format, size, original bytes and SHA. Unapproved, cancelled or held-only assets return 404. The response uses public/no-store so an approval revocation can stop subsequent reads without an immutable CDN cache.
- Existing owner-only artwork staging GET now reports the proposed media reference of each actually stored original; explicitly says the link is not public until approved. Agents may use that exact value when preparing validated platform versions.
- The current owner approval screen explains clearly that approving an exact Studio artwork post may also make its image accessible for later provider scheduling. This is a consequence of the one final owner approval, not an extra media-release permission.

## Deliberate boundaries and remaining gaps
- Media being publicly retrievable after batch approval is not equivalent to a scheduled or published Metricool post. Provider scheduling and receipt verification remain separate.
- The existing visual/fact/rights/dated-research/brand checks still require actual evidence; R2 source storage alone does not invent legal rights or pass those gates.
- There is no unattended ChatGPT Library source-byte ingestion, no automatic complete creative/caption creation, and no native multi-slide carousel in this release.
- Provider fetching of the public URL in practice requires the site's Cloudflare Access and routing configuration to allow unauthenticated access specifically to `/api/social-post-media/*`; this has NOT been verified and must not be assumed. All CRM and private R2 routes remain protected.
- No database migration, new scheduled task, additional cost, customer contact or actual social publication.

## Verification
- 22 focused source and safety assertions, owner JavaScript parsing, 5 direct media-verification scenarios and existing standard-post regression compatibility have been checked in source review.
- Added `.github/tests/studio-social-approved-artwork.test.mjs` with exact-path, media bytes, approval, integrity and no-preview-publication protections. Native execution and signed-in Production acceptance are separate from these checks.
- Release requires Cloudflare Pages/Worker successful build, an actual owner review of a prepared matching current platform variant, and an anonymous/public media GET after that owner approval. Do not create a test publication or relax R2/public route permissions to claim success.

## Next proper production work
Produce complete platform variants and rights/source briefs automatically from genuine finished artwork and copy assets; after an explicit real owner review, confirm exact public media accessibility and schedule via the existing Metricool connection with provider readback.
