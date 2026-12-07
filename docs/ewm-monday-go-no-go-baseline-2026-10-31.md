# Energy With Mark — Monday 2 November 2026 pre-launch baseline and 1% audit

**Report date:** Saturday, 31 October 2026 (Australia/Melbourne). **Authority:** Owner instructed website/visibility agent to run immediately, measure baseline, check fine details and correct issues BEFORE active customer prospecting or promotional launch. No new paid services or customer messages authorised.

## Actual website visibility baseline (do not invent figures)

- Existing scheduled Website & AI Search agent successfully ran on 31 Oct after a direct run_now instruction, completed its own production source work for the new bakery-focused business-energy guide (`a951fdbc16c4a961e488649cbf5a9c251d2f1f99`) and reported Pages deployment successful. Guide linked from Knowledge Hub and Business Energy, with a sitemap entry.
- Source check of 14 top-level public/private HTML route files: homepage, about, energy check, free assessment, detailed calculator, how-it-works, Knowledge Hub, bakery/business/bill guides, bill upload, privacy, enquiry progress and preview-status. Eleven public canonical URLs are listed in sitemap.xml. Current robots.txt publicly allows normal pages and disallows /api/, /crm/ and /progress/.
- Key landing pages reviewed in source: canonical links, unique H1, meta description, viewport, phone, email, privacy and simple route checks. No internal file destination errors found in static root-relative href/src links for the 13 functional page files; the preview-status link to /api/preview-readiness is a dynamic API, not a missing static page.
- Public website reader retrieved home HTML on 31 October, but that reader displayed older homepage content; it could not access freshly deployed /how-it-works/, /learn/bakery-energy/, robots.txt or sitemap.xml, despite Pages build confirmations. Thus *live custom-domain rendering, exact source-to-domain version and mobile appearance not independently verified*.
- Google Search Console and Bing Webmaster Tools: no authenticated property statistics accessible in this run. **Impressions: unknown; clicks: unknown; CTR: unknown; average position: unknown; confirmed indexed URLs: unknown; AI search citations: unknown; attributed qualified leads: unknown.** A site: search or search result alone is not an indexed-page-count or traffic report. Establish performance baselines from the real provider dashboards when available.
- Primary success metric from Monday onward: verified customer journeys (form receipts, booked consultations, real enquiries) and source-attributed new business; do not replace this with published page count or scheduled social content.

## Signature and customer-message audit

- Approved identity: Mark Fitzpatrick; Renewable Energy Specialist; Energy With Mark; Solar • Batteries • Energy Advice; 0434 151 237; mark@energywithmark.com.au; energywithmark.com.au.
- Pre-launch source fix commit c5241356d3a2acb1cc46c6bda7650141f5cca28c: one shared plain-text signature helper added to the CRM's Lark draft, reply, immediate send and scheduled-approved-PDF assembly, plus Workers source for assessment follow-ups, aftercare and outreach. CRM editor and confirmation copy updated. Cloudflare Pages production deploy SUCCESS. **Cloudflare's Worker check for this branch is a PREVIEW BUILD ONLY, not the independently scheduled Worker production release.** Therefore signatures on autonomous scheduled emails are not verified live.
- Lark's own official help explicitly says automatic email processes do NOT receive the Lark composer signature; add text to the actual message body. That justifies source-level transport signatures. Manual Lark desktop and mobile mail must have default signatures configured and a genuine sent-message check, independently of system source. See: https://www.larksuite.com/hc/en-US/articles/475860775577-set-your-email-signature
- For a manual Lark signature, profile picture > Settings > Email > Email signature > Set Up Now; save exact approved identity, then Default Signature Settings for new email and replies/forwards. Check both desktop and phone by viewing draft signature and one controlled harmless message to an address the owner controls. Do not send anything to real prospects as a test.
- SPF, DKIM and DMARC current DNS records, actual Lark mailbox API token validity, authentic send/receive and Sent-folder reconciliation are NOT verified by a repository audit; require authenticated provider/DNS evidence.

## Small-detail website and process checks

- Static nav: 11 public sitemap URLs and unchanged main call-to-actions to 60-Second Check, Free Assessment and Ask Mark; internal links have matching source route files. Outbound social profiles are configured for Facebook, Instagram, TikTok, YouTube and LinkedIn; link targets/external account ownership not independently verified.
- Forms: `free-assessment/index.html` keeps the canonical service consent form, including optional marketing checkbox; `bill-upload/index.html` separately requires bill storage consent; `progress/index.html` is noindex. These are source checks, not completed live customer submissions or a real CRM receipt.
- Privacy improvement staged in this prelaunch group: add noindex/nofollow and no-referrer to the private bill upload page, and no-referrer to the already noindexed enquiry progress page. Their forms and APIs remain unchanged. Source regression test added.
- Full visual mobile/desktop and accessibility (tab order, colour contrast, focus and touch targets), real Core Web Vitals/Lighthouse, actual public canonical HTTP status and all *external* links need browser testing. Do not call these verified from source markup.
- GitHub Actions `calculator-checks` and `Tests and Wrangler dry-run` still showed failure with no accessible logs; source synthetic tests are NOT equivalent to a passing CI suite. Cloudflare Pages build success is separate evidence.

## Monday go/no-go

**Source and Pages:** Customer-facing website and protected CRM functionality are available in production-source/deployment evidence; actual real-customer In Use/Operational still needs authenticated verification. **Mass email/SMS/promotional scheduling: HOLD until verified.** Existing lawful-contact/opt-out controls must be preserved, with no unsafe batch sends just because there is a source patch.

Critical prelaunch checks in owner-friendly order:
1. Verify approved default signature for new and reply email in Lark desktop and mobile, and view one exact controlled Sent item.
2. Confirm incoming business email arrives, CRM can read it, and owner can review/reply without an unexpected send; verify Lark sending status and SPF/DKIM/DMARC using authentic provider tools. Automated Worker Production separately needs deployment/version verification.
3. Confirm that one real eligible customer enquiry submits through /free-assessment/, gets a correct reference and appears once in protected Customers/CRM, without duplicate customer notifications. Verify bill upload and access controls with genuine permission.
4. Open current homepage, How It Works, free assessment and bakery guide on desktop and mobile; verify the call-to-action, menu, phone and email links and the correct current visuals. Test first as a visitor; do not create fictitious production records.
5. Use Google Search Console and Bing Webmaster Tools to verify property ownership and sitemap submissions, capture impressions, clicks, indexed URLs and baseline day; otherwise explicitly mark unavailable and don't fabricate rankings. Check real website analytics only if connected.
6. Review marketing/Metricool scheduled queue and any active CRM email campaign. Keep prospect sends and public promotional releases held until owner signs off on readiness. Research/content creation may continue unsent.

**Acceptance rubric:** Ready = source/deployment and relevant live tests; In Use = first genuine authorised customer follows flow; Operational = repeatable successful delivery, owner follow-up and reliable monitoring. The launch date is an aspiration, not a substitute for verified safety gates.

## Ongoing responsibility

The existing daily AI Business Manager and weekly Website & AI Search agent should make the Monday 08:30 Melbourne check its first priority, report outstanding high-risk issues in plain language, avoid intrusive technical steps and recommend the smallest owner verification where automated access does not exist. No new automation slot is needed.