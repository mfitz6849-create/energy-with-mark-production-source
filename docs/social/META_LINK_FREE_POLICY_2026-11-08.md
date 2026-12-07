# Energy With Mark — link-free Meta social policy (8 November 2026)

Owner-approved account rule: This Energy With Mark Facebook Page is treated conservatively as having **no more than two organic external-link posts or comments per calendar month**. This is an account-level operating limit, **not** a universal Meta policy applying to every Instagram/TikTok/YouTube account. A live account/provider readback, not a producer's claim, must confirm whether a link slot remains.

## New content — public copy

- Routine **Facebook** and **Instagram** captions are **link-free by default**. Do not insert `https://`, `www.`, bare external domains, URL shorteners, or disguised URLs. **Do not move the link into comments** as a workaround. The current complete-post workflow does not schedule or approve first/pinned comments at all.
- Use naturally varied, readable CTAs. Examples for Facebook: “Search Energy With Mark for free solar and battery advice”, “Find Energy With Mark online for a free energy check”, “Follow Energy With Mark for useful energy tips”. Facebook Reels: “Follow Energy With Mark for practical energy advice.” Instagram: “Search Energy With Mark for free energy advice.” Say **“Link in bio” only after confirming that Instagram's actual profile link resolves to the correct Energy With Mark site**. Unverified profile links must not be advertised.
- Tailor copy by platform and campaign objective. No mechanical repeated sentence appended to every post. A useful question, invitation to follow or direct message can be preferable.
- `creative.cta_url:"https://energywithmark.com.au/"` remains a **private internal campaign/tracking destination**. This field is **not public caption text** and does **not** use a Facebook monthly link slot. Private asset URLs, documentation source links and genuine reference citations are likewise not public caption URLs. Exact captions alone determine the ordinary public link check.

## Exceptional Facebook external-link campaigns

The Business Manager may select a maximum of two genuinely valuable owner-reviewed campaigns in a Melbourne calendar month (e.g. the strongest free-assessment campaign). The producer must make that choice visible in the actual **finished v2 post**:

```json
{
  "platform": "facebook",
  "body": "Useful original advice and the approved explicit link...",
  "facebook_link_campaign": {
    "requested": true,
    "month": "2026-11",
    "purpose": "Owner-selected high-intent free-assessment campaign"
  }
}
```

This is a request **for owner review**, not approval and not evidence of an available Meta link slot. It must match the Facebook post's scheduled date in `Australia/Melbourne`. The one-job Social Review explicitly warns that this may consume one of two Facebook links. The owner must approve the **actual exact file and caption** as normal.

**Before any actual scheduling**, the publishing coordinator must inspect the real Facebook Page's published and scheduled external-link posts for that month, including outside the CRM, and validate the actual allowance. The current automated read-only execution controller defaults to **holding all external-link Facebook campaigns until this independent verification is available**. If count, permissions, or provider connection are unknown, do not post and do not silently change the approved caption, schedule, comment, shortened link, account or post.

After genuinely verified capacity, the controller may consider at most `2 - verified already used` link campaigns in the month, and the provider must be checked again immediately before submission. An approved routine caption containing a link without the explicit campaign allocation is held rather than treated as automatic permission.

## Responsibilities and deployment boundaries

**Business Manager**: Plan the two rare campaigns and prioritise conversions, while respecting all existing Meta/native/Metricool posts. **Video Production and Social Asset Production**: Produce final platform-specific captions and complete the creative CTA review upstream. **CRM**: Validate public-copy structure and exact identity on intake; do not rerun creative checks or rewrite text. **Owner**: One approval for exact final media/captions; special Facebook slot request visibly distinguished. **Publishing agent**: Enforce current verified monthly cap and provider state; never schedule an uncertain duplicate. **Analytics**: Monitor branded organic searches, profile visits, follows, DMs, website visits and actual enquiries; with link-free posts not every visit will retain precise UTM attribution.

No prior approved, queued, scheduled or published posts have been edited. Previously approved captions retain their immutable fingerprints. If one conflicts with the current rule, request a revised *new owner decision*, not a silent change.

## Acceptance checks

- Link-free Facebook/Instagram test posts pass; ordinary public `https://`, `www.`, bare domains or short links fail new producer intake.
- Existing private `cta_url` is retained for CRM use and never auto-pasted into Meta public captions.
- Exact Facebook link exception requires explicit month/purpose and a visible owner approval; an unverified external allowance always blocks actual scheduling.
- Real provider-connected scheduling is separate from QA and still requires an external response/receipt; this code **does not itself perform posting**.
- No new subscription. No change to earlier approved/scheduled posts, other platform rules or Facebook Page settings. Profile/bio links remain subject to an actual account verification before agents refer to them.
