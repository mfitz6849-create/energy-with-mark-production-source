# Energy With Mark — FINISHED post transfer (v2)

Authoritative owner decision, 7 November 2026. Applies to **both** hourly ChatGPT production tasks and the existing Energy With Mark business system. The owner receives ONE approval decision per genuinely completed post; no QA job is passed downstream.

## Producer MUST finish first

ChatGPT must retain unfinished kits, source candidates, unrendered scripts, images without captions, and videos pending any claims/rights/brand/audio/captions/accessibility/visual-safe-zone checks *outside the CRM approval queue*. Repair the incomplete step in production. Never pretend an upload failure is a visual failure or a visual pass. Record actual final media SHA-256, byte size and current source ID; all platform-ready copy, exact account IDs, hashtags, alt text and future AEDT dates; recorded original/cleared media/music/logo rights and factual/source evidence; and specific dated QA evidence. A release's claims, rights and visual QA are decided upstream, not repeated by the CRM.

Once all checks **actually pass**, the newer `ewm-social-finished-post-v2` producer does **not** require a repository commit or static source catalogue entry for each new post. Instead, the existing trusted internal sender must transfer the **actual final media bytes**, and the Worker must observe both an exact `verified_private` D1 receipt and matching R2 source ID, SHA-256, MIME, size and held-state metadata. The producer must attach a stable QA evidence reference for that exact revision. Superseded versions do not carry approvals. Neither an unverified email body, a QA JSON alone nor a catalogue row can create an owner approval. Historical v1 source candidates retain their original fixed-catalogue protections.

## Private finished-media transfer

Send the genuine **finished** MP4/PNG/JPG as one existing `ewm-business-internal-transfer-v1` envelope, kind `social_video` or `social_artwork`, from the approved **internal** Class A sender to the Energy With Mark internal mailbox. Include `transfer_id`, `source_id`, `filename`, `sha256`, `bytes` and the actual one file attachment. The existing Worker verifies the exact attachment and stores it privately. Do not send drafts or in-production iterations as social video/artwork transfer candidates.

Then send the COMPLETE package as an independent `social_post_package` transfer with **one JSON file attachment**. Its attachment is `ewm-social-finished-post-v2` and must identify the same exact original source and digest. Never claim the media or package arrived until the private receipt confirms it.

## Completed package JSON example (values illustrative, not a live approval)

```json
{
  "schema": "ewm-social-finished-post-v2",
  "media": {
    "source_id": "EXAMPLE_VIDEO_V1",
    "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "media_type": "video",
    "format": "mp4",
    "rights_basis": "original_generated",
    "rights_evidence": "A precise upstream document describing media generation, music and brand rights."
  },
  "producer_qa": {
    "status": "all_passed",
    "checked_at": "2026-11-07",
    "media_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "evidence_ref": "/Energy With Mark/Social Media Studio/EXAMPLE_PRODUCTION_QA.json",
    "checks": {
      "claims": true,
      "rights": true,
      "brand": true,
      "media_playback": true,
      "captions": true,
      "accessibility": true,
      "platform_format": true,
      "safe_zones": true,
      "audio": true
    }
  },
  "creative": {
    "concept": "Example educational solar video",
    "audience": "Australian business property owners",
    "objective": "Share a specific factual solar planning tip",
    "cta_url": "https://energywithmark.com.au/",
    "research": [
      {
        "claim": "A specific, already checked factual claim",
        "url": "https://www.energy.gov.au/",
        "checked_at": "2026-11-07",
        "recheck_by": "2026-12-07"
      }
    ],
    "caveats": ["This illustrative example is not a real customer result."]
  },
  "platform_posts": [
    {
      "platform": "facebook",
      "account_id": "1205946702606091",
      "title": "Useful solar planning tip",
      "body": "A complete platform-ready caption with a real practical takeaway and CTA.",
      "hashtags": ["#EnergyWithMark"],
      "alt_text": "An accurate description of the final rendered video.",
      "publish_at": "2026-11-20T09:30:00+11:00"
    }
  ]
}
```

For static images set `media_type:"image"` and `format:"png"` or `"jpg"`; a video requires `"mp4"`. The image `producer_qa.checks.audio` field is not needed. Accepted targets are the current Facebook/Instagram/TikTok accounts; YouTube requires a finished video and `youtube_made_for_kids:boolean`. Add multiple complete platform posts for a shared campaign where appropriate (up to four distinct platforms, and YouTube only with video). Use actual current future dates; never copy the example dates or pretend a product can be released just because flags say `true`.

## No duplicate production QA — live implementation, 8 November 2026

**One complete producer QA pass.** The two existing ChatGPT production tasks complete claims, legal rights, brand/logo, audio, scene playback, captions, accessibility, format and safe zones **before** transferring the final exact media. The v2 `producer_qa` receipt must identify that exact media SHA-256, dated check and real evidence reference; a list of invented `true` flags is not proof.

**One private original-file integrity verification.** The Cloudflare owner intake checks actual bytes and SHA-256 at the source transfer, and saves a private SHA-256 + source ID + size + object-key + R2 ETag proof under `studio/transfer-proof/<sha256>.json`. If a legacy image has no usable proof, its bytes are checked once and a matching proof is cached. A changed object ETag forces re-verification and a corrupt file remains held.

**All subsequent CRM steps reuse that proof.** Review, approval and scheduling handoff check the original record, owner approval, provider/destination/time and duplicate receipts; they do **not** re-run AI content QA or re-download the image merely to hash it again. ChatGPT Work still checks its exact approved ZIP bytes against the approved SHA-256 at the handoff boundary; this is an identity check, not another creative review.

**Never waive the safety gates.** Missing evidence is a producer-side correction. An approved post is not scheduled, and an owner-reported schedule is not independently verified publication. Do not turn an absent transfer proof into an imaginary pass or ask the owner to repeat production QA.

## Business system: immediate owner-ready handoff, not QA again

The existing 15-minute Lark Worker intake (after finishing its mailbox processing in the same run) checks **only**: expected transfer envelope, original file digest and bytes, trusted source ID/revision, private R2 media receipt, producer's explicit complete QA attestation, structurally complete captions/destination accounts, future times, and content-identity deduplication. It does **not** re-run producer facts, sources, music, rights, branding, logo/safe-zone or native previews.

It creates one immutable `pending_owner_approval` batch with all applicable platform captions. The owner sees a private video/image preview, the actual words and **Approve to Publish / Request Changes**. Nothing publishes from ingestion. A recorded approval enables the existing publishing handoff; the actual platform receipt still establishes scheduling or publication. Invalid producer packages remain out of approval and cannot starve new work.

Do not resend existing approved unchanged media or duplicate scheduled items. Preserve older approvals, planned placements and source audit history. When transport/credentials break, keep the complete package at source, report the precise failure and retry via the trusted route rather than inventing arrival.
