# Energy With Mark — one social production and publishing system
Updated 8 November 2026. Owner-authorised operating contract. No new subscriptions.

## Authoritative sources and responsibilities

- **One production/business record**: Energy With Mark Production D1 (Cloudflare), with `social_batches` / `social_batch_items` immutable post approvals, `ewm_social_production_queue` current producer and scheduling work, `ewm_internal_transfer_receipts` transfer proof, and `social_provider_receipts` supported provider report history. Private media and Work receipts are stored in the bound Cloudflare R2 `EWM_MEDIA`. The owner's Social Review, Today and `/api/crm/social-lifecycle` read the same saved approval identity; the last endpoint adds `execution` actions via `functions/social-execution-controller.mjs`.
- **Business Manager**: chooses topics using verified Australian energy/customer/analytics context and the current production queue, prevents duplicates, and reviews genuine traffic/enquiry outcomes. No separate spreadsheet, marketing CRM, or competing social plan.
- **Video Production**: hourly ChatGPT task: completes actual MP4, narration/presenter editing, caption, soundtrack, brand, legal and safe-zone checks. One source ID and one exact final revision.
- **Social Asset Production**: hourly ChatGPT task: completes original image posts and also coordinates *already owner-approved* publishing. It checks the exact saved D1/R2 work order and live available provider before any scheduling; it never grants approval on the owner's behalf.
- **Owner**: one decision per complete immutable image/video campaign: Approve exact file and all platform captions, or Request changes. No creative QA is repeated in CRM.
- **Cloudflare Worker**: every 15 minutes, consumes privately delivered verified original media, matches the complete producer v2 JSON to the same SHA/source and producer QA evidence, prepares only one `pending_owner_approval` batch, reconciles scheduling receipts into private R2 and updates the internal Production Manager.
- **Publishing provider**: actual source of scheduled/published truth, not ChatGPT words or stored screenshots. Metricool connector currently installed. Buffer/Social Champ/native platform scheduling must be used ONLY when a valid authenticated route and quota are actually available; do not assume provider API access.
- **Analytics**: published post -> privacy-safe UTM/source traffic -> verified GA4/Cloudflare/Search Console visits, clicks, genuine enquiries, follow-through. GA4 counts consenting visitors only. Do not invent conversion counts.

## One journey

1. Business Manager identifies an actual need. Producer picks the next highest-priority `ewm_social_production_queue` job by source_id; it may prepare a relevant new job only when existing approved/live content is not being duplicated.
2. Producer repairs unfinished material rather than creating V22, V23 without closure; it signs off *real* render/visual/sound/claims/logo/rights QA with exact file SHA, file size, evidence references and complete platform captions/hashtags/alt text/accounts/future dates. If a right cannot be substantiated, replace that component with original evidenced media. No fake all_passed flags.
3. Producer registers current exact SHA/source in the trusted Studio catalogue and sends the actual MP4/PNG/JPG attachment via pre-existing Class A Gmail INTERNAL ONLY -> `mark@energywithmark.com.au` Lark inbox, `ewm-business-internal-transfer-v1`, kind social_video or social_artwork. Then sends the complete `ewm-social-finished-post-v2` JSON by the separate social_post_package envelope. Email SENT is not intake; require D1 verified_private original and pending_owner_approval readback. Source cannot be trusted from attachment contents alone.
4. The owner-facing job displays the original private file and exact Facebook/Instagram/TikTok/YouTube captions. Request changes writes a private correction record, marks the batch HELD and returns the same source to the Production Manager. The next edited revision requires its own SHA and single new owner decision.
5. Approve saves `approved_pending_handoff` and an immutable work order with stable `action_key` per platform item. It does NOT immediately imply a provider submission. No content edits or automatic changes of the approved time.
6. The existing hourly Social Asset task, when authorised data and a connected provider are available, reads exact approved work through read-only Remote Desktop Commander/Cloudflare Wrangler, checks the source hash, past reports, other scheduled items, account, provider capacity, media and immutable time. The **only** candidate for a new schedule is `approved_awaiting_schedule`. If an earlier R2 Work report exists, never submit the action again until independently reconciled. Metricool first when it has independently verified free monthly capacity; existing Social Champ, Buffer and native only with proven live authenticated access. No paid plan.
7. After a provider genuinely accepts an item, the publisher records its real post ID, URL, source, exact time and action_key. The connected ChatGPT publisher may return `ewm-social-schedule-receipt-v1` in a one-file `social_schedule_receipt` transfer through the same internal Gmail->Lark route. The Worker validates owner approval, source, action_key and time, then saves an explicitly **reported_unverified** receipt under `social/work-schedule-receipts/v1/<action_key>.json`. This blocks duplicate scheduling. An owner-only Work/browser return remains a fallback. Missing ID/URL means HOLD, never a fabricated success.
8. After the scheduled time, independently re-read the real provider post/public URL and record only verified outcomes. Do not turn a provider planner PENDING or Work-reported schedule into a publication count. Current D1 provider receipt table is not automatically populated by all outside services: absence is UNRECONCILED, not proof that an existing native/Metricool post did not publish.
9. Monitor actual platform and website analytics. Prefer action-based improvements: inbound messages/enquiries, qualified leads, clicks, retention and useful engagement over counts of produced kits.

## Reliable current access

The authorised connected Windows device has Wrangler version 4.92.0 in **<authorised-local-workspace>**. Remote Desktop Commander may use it only when the authorised device is online. From PowerShell use:

```powershell
Set-Location '<authorised-local-workspace>'
npx.cmd --no-install wrangler --version
npx.cmd --no-install wrangler d1 execute ewm-business-crm --remote --command "SELECT id,status,manifest_json,manifest_sha256,approved_at FROM social_batches WHERE status IN ('approved_pending_handoff','handoff_pending','reported_unverified') ORDER BY approved_at DESC LIMIT 8" --json
```

Do NOT execute an npx install in an unconfigured scratch working directory. Restrict reads to indexed/small result sets to protect D1 quota. Never print access tokens. If task execution lacks device/browser/plugin access, no automatic handoff is proven and the item stays in the correctly labeled queue.

## Business-system statuses (canonical)

- `awaiting_owner_approval`: one finished exact batch needs a decision.
- `approved_awaiting_schedule`: owner approved immutable item; no schedule receipt; one provider action permissible after live duplicate/capacity checks.
- `scheduled_reported_unverified`: ChatGPT/Work/source reported a schedule; do not submit again; fetch provider readback.
- `scheduled_provider_confirmed`: independently verified scheduler ID and time; wait, then verify actual posting.
- `published_reported_unverified`: claimed to be published, without adequate public/provider readback; cannot count as published.
- `published_provider_confirmed`: actual independent provider/publication proof; report and measure.
- `approval_time_expired`: exact approved date is past; create a new exact future-date decision, never silently shift.
- `publishing_route_blocked`: quota/login/provider failure; preserve the approval and any previous provider attempt.
- `producer_correction_requested`: owner's feedback saved; producer repairs the source revision. No automatic owner approval.
- `original_not_received` catalogue entries are HISTORICAL SOURCE REFERENCES, not separate urgent owner jobs.

## Safety and acceptance

Protect existing 43 original native placements, additional native items and Metricool scheduled posts; recheck current provider state because counts and dates can change. No rescheduling, duplicate posting, unapproved public sends, customer email from Class A or extra paid subscriptions. November Metricool capacity was reported full; an authenticated verified free slot must be established before any November addition.

Acceptance for **each actual image and video**: checked source bytes -> verified private transfer -> correct complete owner approval screen -> saved exact owner approval -> one real provider schedule, with unique stable ID and approved media/time -> saved receipt -> independent publication readback after due -> measured traffic/enquiries when attribution exists. Tests of code or an emailed receipt alone do not prove this entire production journey. The CRM will show honest partial/blocked statuses until external provider evidence is observed.
