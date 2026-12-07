# Energy With Mark — complete social image post package contract

31 October 2026. Machine-friendly contract for the existing Social Asset Production agent; **not** an owner task.

## Output
A single UTF-8 JSON file, one creative topic, one exact original PNG or JPEG and one to three finished captions for the intended EWM social channels. The file is intended for a simple upload into Social Media → Review Posts; the protected CRM validates it and creates ONE pending immutable review record. It never approves, schedules or publishes anything.

Produce **only when**:
1. The image is an actual, final original Studio PNG/JPEG uploaded to private Cloudflare R2, not a Library filename or concept. Read the **current** owner-only `/api/crm/artwork-staging` evidence for `hosted:true`, `source_id`, `sha256`, `format` and `proposed_post_media_url`. Do not fabricate a record or infer a source SHA from a filename.
2. The artwork's brand QA used the actual current owner-approved EWM mark. State the date and concrete visual QA finding. This is still owner-review evidence, not independent proof of rights.
3. Source research for every factual post includes the exact public original URL, a real claim checked on its stated date, and a genuine future recheck date. Do not invent publication dates, fees, subsidy amounts, rebate eligibility, quotes, customer cases, energy savings, equipment sizes or testimonials.
4. Rights evidence is specific to the original graphic or documented licence, not simply the words "rights verified". If rights are uncertain hold the post. Brand, legal rights and accuracy are finally reviewed by the owner.
5. Captions are genuinely different where platforms need it, short, plain Australian Years 5–7 English, helpful and personal, with a simple call to action. Produce for Facebook and Instagram first; use TikTok image only where its format is actually supported. YouTube image posts are not supported by this contract. No carousels masquerading as one image.
6. Keep a realistic future publishing time in full ISO 8601 with Melbourne offset. This is proposed; the publisher can still schedule only after an immutable owner approval and provider readback.

## JSON shape (placeholder template only — DO NOT upload this sample)

```json
{
  "schema": "ewm-social-complete-image-post-v1",
  "artwork": {
    "source_id": "EXACT_CURRENT_STUDIO_SOURCE_ID",
    "sha256": "ORIGINAL_64_DIGIT_SHA256",
    "format": "png",
    "rights_basis": "original_generated",
    "rights_evidence": "Concrete original artwork creation or licence record and factual owner-review evidence",
    "brand_review": {
      "checked_at": "YYYY-MM-DD",
      "correct_current_logo": true,
      "notes": "What was actually checked against the current approved EWM logo"
    }
  },
  "creative": {
    "concept": "Brief specific topic",
    "audience": "Australian homeowners or named business audience",
    "objective": "What helpful action should a reader take?",
    "cta_url": "https://energywithmark.com.au",
    "research": [
      {
        "claim": "One specific independently checked factual claim",
        "url": "https://ORIGINAL_SOURCE",
        "checked_at": "YYYY-MM-DD",
        "recheck_by": "YYYY-MM-DD"
      }
    ],
    "caveats": ["A meaningful, accurate limitation to the advice"]
  },
  "platform_posts": [
    {
      "platform": "facebook",
      "title": "Optional short title",
      "body": "Finished friendly and factual caption of 20–5000 characters",
      "hashtags": ["#EnergyWithMark"],
      "alt_text": "Actual visual content of the original finished image",
      "publish_at": "YYYY-MM-DDTHH:MM:SS+11:00"
    },
    {
      "platform": "instagram",
      "title": "Optional short title",
      "body": "An Instagram-appropriate finished caption with a clear call to action",
      "hashtags": ["#EnergyWithMark"],
      "alt_text": "Actual visual content of the original finished image",
      "publish_at": "YYYY-MM-DDTHH:MM:SS+11:00"
    }
  ]
}
```

No owner-facing raw account IDs, hash calculations, JSON editing, platform-by-platform forms or repeated approvals should be necessary. The CRM derives the platform destinations, canonical media link, SHA, exact caption hashes and immutable batch IDs. Use only the actually checked data.

## Existing protected API and acceptance
- Owner-only, same-origin `POST /api/crm/social-workspace`: `{ "action":"prepare_complete_image_post", "post_package": <above JSON> }`.
- Source catalogue must contain one unambiguous eligible current original source. Cloudflare private R2 HEAD metadata and actual image SHA are read back; the body and brand/rights records and current dated claims must pass existing social rules.
- Atomic D1 transaction writes a single `social_creatives` revision, the platform-specific `social_variants`, an immutable `social_batches` `pending_owner_approval` and `social_batch_items`. Duplicate exact packages are held. Failed validation writes nothing.
- The owner then sees the exact image(s), platform captions and final publishing consequences and makes ONE approval decision. That approval can allow the associated original image to become publicly retrievable for later provider scheduling; it does not itself schedule or publish. Metricool receipt must verify actual provider events.
- No automatic ChatGPT Library-to-Cloudflare file-byte integration, carousels or direct CRM-to-Metricool scheduling is established by this contract. Never claim these parts operational.

## Quality test
Prefer deliverable packages with two genuinely different current audience-specific captions, actual PNG/JPEG from the Studio's original ZIP, current EWM logo, verified visual QA, authoritative evidence, real rights evidence, and no false claims. Store the finished JSON next to the original Studio artwork package; do not replace historic files.
