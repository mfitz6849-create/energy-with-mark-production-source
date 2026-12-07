# Energy With Mark — One social production and publishing system
**Operating instructions and acceptance standard · 8 November 2026 · No new subscriptions**

## Single source of truth
The owner-facing system at `energywithmark.com.au` is authoritative. Production D1 holds creative/source priority, exact platform post versions, immutable finished post batches, owner approval, and durable internal intake. Private Cloudflare R2 holds checked original media and per-platform Work/connected-scheduler receipts. The ChatGPT scheduled tasks and Metricool account are connected services, not separate CRMs.

## Who does what
**Business Manager:** reads genuine conversion/opportunity data, requests varied useful topics, observes publishing and follow-through. No unsupported spending or publishing.

**Hourly Video Production:** reads the priority queue when authenticated, finishes current video corrections, makes genuine original videos, captions/alt text, reliable music and image rights, correct branding, actual render/safe-zone QA. It sends ONLY real completed final MP4 plus the complete `ewm-social-finished-post-v2` package.

**Hourly Social Asset Production:** finishes actual original artwork and captions. Because the owner has the five-task scheduling limit, this EXISTING task also coordinates approved publication when an existing provider is actually connected, has verified capacity, and returns an exact schedule receipt to the business system. It never publishes a held/unapproved post.

**Cloudflare Worker (15-minute):** receives Class A INTERNAL sender → Energy With Mark Lark mailbox, verifies exact source/byte SHA and version, stores completed media in private R2, registers one immutable D1 pending-owner batch, then refreshes the Production Manager. It also matches any connected-provider scheduling receipts returned by the same internal transport to the exact approved platform item and stores them privately, with status **reported, not verified**. The Worker cannot directly call Metricool/Buffer/native platform APIs: those credentials are not configured and it never pretends to have scheduled anything.

**Owner:** opens Today → one complete image/video post with all exact platform captions, clicks **Approve** or **Request changes** ONCE. Nothing is posted on preview or content ingestion. No duplicate approval for the same unchanged revision.

**Connected publishing service:** reads exact saved approved item (and future time), checks duplicate provider schedules, monthly capacity and destination, and attempts scheduling through an existing connected Metricool or authenticated native/Work route. The fallback is Work's existing exact ZIP and provider receipt return, without asking for another creative approval. Actual provider credentials/session must genuinely be accessible for this step to succeed.

**Publication verifier:** later checks exact provider item/public URL independently and only then marks a post provider-verified published; recording a private Work/Social Champ/ChatGPT receipt is not that confirmation.

## Real workflow
1. **Plan:** Business Manager and prioritized `ewm_social_production_queue` select a useful topic and an existing unfinished content item. Old catalogue sources remain historical, not extra owner jobs. The two production agents coordinate against current source identity.
2. **Produce:** Producer completes image or video, including rights, factual sources, dates, format, copy, accessible alt text and one exact revision SHA/byte count. Unfinished assets stay outside approval.
3. **Private intake:** Producer uses the existing `EWM INTERNAL TRANSFER V1` envelope and actual final media attachment and then completed post JSON. The 15-minute Worker verifies it into R2/D1. A sent email, ZIP held, source catalogue row or script does NOT count as imported.
4. **Approve:** CRM status `pending_owner_approval` appears as ONE job in Today, even where that same batch has four platform captions. Owner's approval binds that immutable batch and moves it to `approved_pending_handoff`. Request changes holds that batch and returns explicit producer feedback as an internal priority job; a new revision must come back for review.
5. **Schedule:** Connected ChatGPT Social Asset Production checks the actual approved work before creating new content, uses connected provider with valid free capacity and duplicate checks. Owner's current November Metricool Free allocation is full; do not force an upload or upgrade. If available only through an actual authenticated Work/browser, the Work ZIP is the controlled fallback. No more than one provider per exact platform item.
6. **Return result:** After genuinely successful scheduling, the coordinator prepares `ewm-social-schedule-receipt-v1` JSON (exact batch ID/item ID/item hash/action key/platform/real provider post ID, URL, exact original scheduled time and checked time). It sends from existing approved Class A internal sender to the EWM Lark internal inbox in one `social_schedule_receipt` transfer. The Worker checks the prior owner approval, original item fingerprint, media source and unchanged time, then stores `social/work-schedule-receipts/v1/<action_key>.json` with `provider_verified:false`. This status blocks duplicate scheduling. An accepted email alone is not a stored receipt.
7. **Publish/verify:** After the scheduled moment, retrieve real provider publication evidence. Only individually matched independent readback sets the provider-confirmed publication class. A pending schedule, automated sending request, Work receipt, cached Metricool snapshot or historical plan must not be called published.
8. **Measure:** Compare confirmed published items with current connected social analytics, tagged link visits, and genuinely recorded enquiries. GA4 counts consenting visitors; Cloudflare visitor counts can differ. Do not claim exact attribution unless the enquiry record captures the campaign.

## Where to look
- **Today:** only current finished posts requiring an owner decision.
- **Social Media → Where are my posts now?:** one live, read-only lifecycle of actual approved batch items, provisional reports, and independent provider confirmations.
- **My Business → Social media — production to publication:** same source and same counts.
- **Social Media → Work handoffs:** exact approved unscheduled posts and returned receipts; only used if a connected publishing service cannot finish automatically.
- **Advanced Production Manager:** source/revision and exception work, separated from owner approvals.

## Boundaries and outstanding acceptance
- No new subscriptions, no automatic spending, no extra owner approval, no unapproved publication or changes to earlier schedules.
- **The Worker does NOT have Metricool/Buffer/native publishing credentials.** There is no guarantee an hourly ChatGPT task has an authenticated provider session on every run. When it does not, mark the item held/unscheduled with a real cause; do not simulate success.
- A provider scheduling report via internal mail or Work is ALWAYS provisional until actual platform confirmation. The CRM's `social_provider_receipts` table may still contain zero provider-verified records even while older posts are live externally.
- End-to-end Operational means one real finished image AND one real finished video complete: real original and upstream QA → SHA-verified private intake → owner one-click approval → correct provider scheduled ID/time → exact receipt returned to CRM → independent publication readback. Stale/expired times must be returned for a fresh reviewed time, never silently shifted.
- Security: never transfer customer lists or secrets through a social package, never expose private R2 originals before approval, and never write fake provider IDs.
