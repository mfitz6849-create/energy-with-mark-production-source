# Energy With Mark — Owner-first One-Decision Design Standard
Date: 2026-10-31 | Status: Owner-directed operating requirement, implementation staged by section.

## Expert design decision
One job, one screen, one plain-English decision. The owner must not need to understand file hashes, manifests, rights evidence schemas, Cloudflare, source imports, content batches, publishing providers or integration settings. The system must do routine work and present exceptions only when a person must decide.

## Across all 12 business sections
1. **Automatic preparation:** AI/scheduled processes gather evidence, validate sources, draft copy, build assets, check data and save work. Preserve source and customer privacy.
2. **One owner decision:** Each final customer-facing action is presented as one complete package showing what will happen; one large Approve button or Request changes. No duplicate stages, multi-page wizards, approval re-prompts, scroll mazes, pop-up confirmation after Approve, or required checkbox when the owner has chosen the explicit action.
3. **Safeguards before approval:** The system checks identity, recipient, content, rights, financial claims, date/time and underlying records. Unclear or unsafe work stays held and becomes a producer/agent task. No fabricated clearance or silent bypass.
4. **Clear status:** Preparing → Ready for review → Approved → Scheduled / Sent / Delivered (provider-verified) or Needs changes. Only display states for which evidence exists.
5. **Automated next action:** After owner approves, the system advances using only its existing explicit permissions and verified connected provider capabilities. Do not equate saving approval to sending/publishing. Unknown rights or failed connections cause a hold, not a second owner approval.
6. **Corrections:** Technical faults, missing files, logo fixes and responsive design are producer tasks, not owner tasks. If an exact version changes, present only that changed version for a new decision, not unaffected approved items.
7. **Accessibility:** One responsive card per job, 16px+ body, 48px+ controls, working keyboard focus and audio/video playback, mobile-first. Hide code, digests, database IDs, manifests, debug output under All tools.
8. **Evidence:** Bind approvals to immutable exact content + owner identity + time. Maintain audit logs, idempotency, same-origin authentication and privacy. Older approvals remain valid for unchanged source and caption versions.
9. **No extra spending:** Reuse connected Cloudflare, ChatGPT Library and Metricool and approved current free plan. No new paid service.

## Social Media implementation (first implementation)
- Replace three separate daily review areas with one **Finished posts** card for exact video + four platform captions.
- One click Approve records combined content/copy permission with a single exact SHA-256 caption digest and MP4 digest. A second button opens a plain-English change request.
- Previous individual approvals are read and honoured. No owner reapproval of unchanged clips.
- Automatic private media, content and original source checks continue. Known logo fault on Time-of-Use 092 remains held; source-rights verification is not waived.
- No silent Metricool publishing, no automated public-media release, no provider state inferred from owner approval.
- Retain old advanced tools for diagnostics only and gradually retire duplicate steps after live testing.

## Suggested next section-by-section UX audit (not marked complete)
Today, Customers, Find Customers, Assessments, Proposals, Messages, Calendar, Social Media, Website, Agents, Knowledge/Research and Reporting: inventory all owner clicks, classify mandatory owner decisions vs machine tasks, replace duplicated steps, preserve exact compliance conditions, perform authenticated integration tests, and measure time/clicks per core job. Only call a workflow Operational after real-world repeatability.
