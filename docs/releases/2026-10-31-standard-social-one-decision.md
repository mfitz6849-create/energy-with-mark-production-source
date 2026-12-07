# Energy With Mark — ordinary image and graphic social posts in one-decision owner review

Date: 31 October 2026, Australia/Melbourne

## Purpose and delivered UX
The earlier single-click Social Media owner review handled four specific finished private videos but hid the old batch-based ordinary-post approval flow. This change brings exact standard image/graphic posts back into the SAME daily Review Posts screen.

- The main review displays current verified pending batches containing exact hosted media, platform-specific captions, proposed times and source/rights details.
- Every image or video in the set must visibly load for the single **Approve this exact post for later scheduling** button to become available.
- That click does not post anything. It re-reads the exact server-verified immutable batch and version SHA, invokes the original guarded **approve_batch**, then confirms the approved saved state.
- Saved artwork/graphic platform versions which have not yet been batched are grouped only by the same exact creative ID and revision. One explicit **Prepare this post for review** action checks the exact images, copy, sources, rights and timing and opens the complete owner review. No checkbox collection, duplicate batch approval or second confirmation pop-up.
- Ordinary posts are counted separately alongside private-video approvals on the Social Media home; an unavailable source is reported, not counted as zero.
- Prior approvals and old technical forms remain untouched in All tools. The earlier owner video one-click workflow remains unchanged.

## Server safety
The Social Workspace read API now reports a read-only **already_batched** flag for platform variants using the existing social_batch_items uniqueness table, so older approved or pending items aren't offered again.
Before **prepare_batch** creates an immutable pending record, the server now verifies its manifest, all hosted asset bytes and SHA-256, current source/research and timing conditions, and unchanged evidence. A Library source reference is NOT enough. Unavailable or changed artwork is held rather than producing an unapprovable pending batch.
The original **approve_batch** still revalidates all immutable content and exact media, and no external scheduler/provider call was introduced.

## Explicit gaps
- Media source catalogue / ChatGPT Studio Library metadata is not actual image transfer or hosting. Original image bytes, SHA-256, attribution and permissions still need verification and an eligible saved platform variant before approval. Do not claim a finished normal post is Ready because an image brief or reference exists.
- Existing standard social_variants support one media asset per platform variant. A true multi-slide carousel is NOT yet a working native multi-image post type.
- Existing approved batches need a separate scheduling handoff through Metricool/ChatGPT with provider confirmation. Owner approval itself never proves scheduled/published.
- A persisted owner "Request changes" workflow for old standard-batch posts still needs a safe versioned feedback store; it must not be faked by a non-saving button.

## Verification / acceptance
- Six dedicated regression groups were executed against the exact source snapshots; all passed. 21 targeted source checks, browser-script parsing, and page tag balance passed separately.
- Source integration and Cloudflare build need separate verification. Signed-in Production UI and a real approved image post across its provider delivery have not been confirmed.
- No social post was scheduled or published; no customer data or paid services were involved.

## Next production improvements
1. Implement a verifiable free-tier artwork intake of exact generated PNG/JPEG files with legal/brand/source evidence into the existing private media store and automatic platform-ready captions.
2. Build one owner feedback-and-revision route for complete image/carousel/video packages, bound to an immutable version.
3. Add a true multi-image carousel model and a provider-confirmed scheduling pipeline for current approved content, without repeating owner approvals.
