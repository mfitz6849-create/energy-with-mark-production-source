# Manychat Free — Instagram CHECK to CRM attribution

**8 November 2026 — owner-reported Instagram CHECK live; website CRM attribution implementation.**

## Existing accounts

The same Manychat Free workspace contains Energy With Mark Facebook Page ID `1205946702606091` and the Instagram business account. The owner confirms Facebook CHECK, its assessment button, and STOP were tested from another account. Instagram CHECK is visible as LIVE with its "Message contains CHECK" trigger enabled and default reply disabled; the owner reports it working. Do not create duplicates, reconnect, or alter the Facebook automation.

This implementation does NOT make the CRM a live Manychat inbox. The Free plan remains in use. Do not upgrade, buy API features, import DM contacts, infer marketing consent, or initiate cold messages. Actual Instagram CHECK sends, opt-outs, and a genuinely submitted assessment attribution still require distinct evidence, unless later confirmed.

## Exact Manychat Instagram CHECK button

**Label:** Get Free Assessment

**Action:** Open website

**URL:**

```
https://energywithmark.com.au/free-assessment/?request=assessment&utm_source=instagram&utm_medium=dm&utm_campaign=ig_check_v1#enquire
```

This must be the URL on the existing Instagram automation's button for website source matching. The Facebook button remains:

```
https://energywithmark.com.au/free-assessment/?request=assessment&utm_source=manychat&utm_medium=messenger&utm_campaign=fb_check_v1#enquire
```

The owner's current Social Media setup page `/crm/social/messenger-pilot/` shows both URLs for copying. Changing a link is not an instruction to send messages or to change an existing post.

## How website and CRM integrate

1. An Instagram user voluntarily messages CHECK, receives a permitted Manychat reply, and clicks the external assessment button.
2. The existing website checks the exact public `utm_source=instagram`, `utm_medium=dm`, and `utm_campaign=ig_check_v1` triple. Any other combination does not create a social referral.
3. Only when that visitor **submits** the ordinary assessment form with the existing service response consent does `site.js` send a small `social_referral` object in its normal `/api/enquiries` POST.
4. The Cloudflare API independently rechecks the allowlisted triple, then saves the existing person / opportunity / enquiry and the `public_enquiry_received` event:
   - Summary: `Website enquiry — visitor-reported Instagram CHECK campaign`
   - Source: `public_website`
   - `social_referral`: `channel=instagram_dm`, `provider=manychat`, `campaign=ig_check_v1`, `purpose=requested_energy_check`
   - Evidence: `visitor_supplied_website_campaign_labels`, `provider_conversation_verified=false`, `consent_not_inferred=true`
5. The existing CRM customers and Today's work show the received enquiry for ordinary owner follow-up, with its source distinguished from Facebook. No independent marketing opt-in is added.
6. The same pipeline separately supports the already-working Facebook `manychat/messenger/fb_check_v1` triple.

## Privacy and interpretation

Campaign labels are **self-reported by URL**, not signed Manychat webhooks or proof of an originating Instagram account. Someone can forward a link. The system therefore labels the enquiry *visitor-reported*, not *platform-verified*. Only accepted enquiry submissions create CRM contacts. No Instagram/Meta account IDs, contact lists, message histories, chat transcripts, tokens, or raw referral URLs are copied.

Optional Google Analytics can receive the safe general `utm_source/utm_medium/utm_campaign` labels only when the visitor explicitly accepts analytics; Google Analytics cannot prove the person was a Manychat contact. Marketing consent remains separate, optional, and unchanged.

## Acceptance criteria and remaining external checks

- [x] New allowlist added for Instagram separately from Facebook.
- [x] Original website and CRM enrolment, identity, consent, and duplicate protections preserved.
- [x] In-memory integration test creates a legitimate synthetic Instagram enquiry with the correct source, while keeping marketing consent false.
- [x] Unit test rejects mismatched or fabricated Instagram/Facebook channel combinations.
- [ ] Read back the **actual** URL configured on Manychat's Instagram button; the latest screenshots show the button but not its full URL.
- [ ] Observe a real person's Instagram CHECK message and button navigation (the owner reports automation working).
- [ ] Observe the first genuine, voluntarily submitted Instagram-attributed enquiry in the live CRM. Do not submit fake customer data to Production.
- [ ] Verify current provider STOP/opt-out result where specifically evidenced.

No existing Manychat automations, user conversations, live customer records, scheduled social posts or owner approvals are changed by this CRM attribution code. No D1 schema migration is required.
