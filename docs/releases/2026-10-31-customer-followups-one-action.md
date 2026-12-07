# Energy With Mark — Customer follow-ups, one action per customer

Date: 31 October 2026 (Australia/Melbourne).

## Changes
- Messages & Follow-ups groups verified actions only under the same exact saved customer UUID. Every saved message and overdue commitment stays available. Unlinked emails remain separate; names, subjects, email addresses and approximate matches are never used for identity inference.
- A group presents one direct action: Open exact Inbox message or Open customer task. A secondary Why this action? option shows the high-level next step; full who/what/where/when/why/how and evidence are available in an optional detail view.
- Contact or identity restrictions stay highest priority for the same verified customer.
- Today unlinked email links now point to the matching saved Inbox message via a bounded focus_message link, without sending or changing any state.
- Current Lark Inbox/Sent, original guarded drafts/replies/send, customer and proposal approvals and provider delivery evidence remain unchanged.

## Verification
- 17 of 17 targeted source/safety assertions, three JS parser checks and four grouping behaviour cases passed in the source review.
- Cloudflare build must pass for this release commit. The actual signed-in owner view, single-click navigation and repeatable customer outcomes remain to be verified; do not mark In Use or Operational from code deployment alone.
- No email, customer message or follow-up was sent, saved, dismissed or completed by the release.

## Follow-on work
- Real replies/unsubscribes and delivery state still depend on connected Lark synchronization; future automation should create evidence-backed drafts and only execute sends with existing permission and anti-duplication checks. Do not infer an unanswered or overdue state from old Inbox timestamps alone.
