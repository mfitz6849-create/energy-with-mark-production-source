# Energy With Mark — Social Video Owner Review Production Release

Release date: 2026-10-31 (Australia/Melbourne)

## Scope
- Private owner content review for exact SHA-256 matched hosted MP4 video files in Social Media → Review posts.
- Explicit watch-and-check confirmation, Approve video content and Request changes actions.
- Immutable decision history in existing EWM_MEDIA R2 storage.
- Existing platform caption, rights, scheduling and publishing approvals remain independent.
- Original playback-test EWM_VIDEO_087 remains on visual hold; revised 089_R2, 090_R2, 091_R2 and original 092 remain eligible for private content review only.

## Observed before release
- Owner screenshot: five of ten video source files privately hosted, including all four requested.
- GitHub source-level safety checks and JavaScript syntax checks passed, but no signed-in runtime test performed.
- A successful Cloudflare preview-build check is not production deployment evidence.

## Production acceptance still required
1. Verify Cloudflare Pages Production deployment shows THIS commit and succeeded (not branch Preview).
2. Open /crm/social/#view=review as authenticated owner and confirm four video players render and can play with sound; old 087 remains on hold.
3. Confirm exact-hash owner review saves and persists after refresh. Do not imply approval of platform captions or publication.
4. Verify no changes to posted content, provider scheduling, unrelated data, email or customer records.

No files are automatically transferred from ChatGPT Library. Existing manually hosted videos remain stored and held.
