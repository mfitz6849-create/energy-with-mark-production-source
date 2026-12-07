# Energy With Mark — real original social artwork intake (private R2)

Date: 31 October 2026, Australia/Melbourne.

## What was built
- A Production-host-only, Cloudflare Access owner-authenticated private artwork intake under `/api/crm/artwork-staging`, reusing the existing `EWM_MEDIA` R2 binding. Does not require a new paid provider.
- GET lists current eligible original Studio Library artwork source candidates, independently bound to a source ID, original SHA-256 and exact ZIP member. R2 HEAD checks confirm any already-stored file; a source reference by itself is not a media file.
- POST accepts only one exact SHA-256-matching PNG or JPEG with real image file signature, original source ID, size ≤8MB, same-origin owner action and unique current source identity. Conflicting R2 objects are never overwritten.
- The original is stored at `studio/artwork/{sha}.{png|jpg}` with immutable content fingerprint and `source_kind=verified_studio_artwork,state=held`. It remains PRIVATE and UNRELEASED. An owner-authenticated, no-store preview endpoint permits checking the actual image only inside the owner workspace.
- The normal Social Media artwork area now accepts original ChatGPT Studio ZIPs or up to 12 directly selected PNG/JPEG files in one file chooser. ZIP extraction occurs locally in the browser with strict directory, path, encryption, size, CRC and source-SHA verification. Unknown, unsafe, stale and mismatching artwork is not uploaded.
- For common compressed ZIPs, it uses native bounded raw DEFLATE if available; otherwise the owner can select PNGs after local extraction. Up to 20 matched original assets may be transferred, without requiring the owner to pick individual images from a bundle.
- The owner sees true private hosting status, original assets still missing, and whether any files were held. No publishing, social post approval, customer messages, invented rights evidence or automatic provider release is performed.

## Critical limits, not hidden
- ChatGPT Library is NOT directly mounted into Cloudflare R2. The current toolchain cannot automatically retrieve image bytes from the user's Library. The owner must still select the original ZIP on their device or supply the finished assets through an expressly authorised connected transfer. Do not describe this as unattended end-to-end automation.
- The Studio source catalog contains exact file hashes, not checked publicity rights or content accuracy. Staging is not final media QA, owner approval or public hosting; all images remain HELD.
- The existing Social Workspace batch release requires an independently retrieved public-hosted image URL, fresh dated facts, checked rights and the exact platform caption. This private staging step intentionally does not meet the public release condition.
- Genuine multi-image carousel format, one-click persisted change requests and provider-verified Metricool scheduling still need separate work. Owner approval does not mean scheduled or posted.

## Review and tests
- 22/22 targeted source and safety assertions, two browser scripts parsing, HTML tag balance checked.
- Four direct in-memory browser-ZIP cases executed: valid matched image, CRC-corrupted image, path traversal entry rejected, standalone exact PNG matched.
- Five Node regression test groups added to repository, but native CI and signed-in Production browser acceptance must be observed separately; do not claim operational until a genuine original Studio artwork zip is ingested and privately previewed in the real owner session.
- No database migration or change to public site. Existing video, assessment, social rights and publication controls unchanged.

## Next safe implementation
1. A properly authorised original-media byte transfer from ChatGPT Library/connected app into R2, without asking owner to download ZIP, once a real file-read bridge exists.
2. Separate verified image QA and one permitted release of each exact media file to a business-hosted URL suitable for publishing, with dated fact, rights and version gates.
3. Automatically create immutable complete platform-specific variants and their captions, then one owner decision; add genuine carousel representation and provider-confirmed Metricool scheduling.
