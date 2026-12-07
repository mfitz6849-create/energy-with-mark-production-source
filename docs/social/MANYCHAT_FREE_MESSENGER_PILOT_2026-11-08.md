# Energy With Mark — Manychat Free Facebook Messenger pilot
**8 November 2026 · Status: software/CRM attribution prepared; external Facebook Page connection NOT YET authorised or tested.**

## Why this pilot exists
- **One platform to start:** Facebook Messenger for the existing Energy With Mark Facebook business Page (Page ID `1205946702606091`). Instagram is a possible **second** channel later, not part of this first launch.
- **Zero additional cost:** Manychat Free currently offers up to **25 active contacts/month**, one inbox seat, two channels and four live automations. Do not upgrade, provide a credit card or select paid Marketing Messages/Broadcasts.
- **One inbound automation:** someone voluntarily messages `CHECK`. No cold DMs, bulk scraping, opt-in lists, proactive marketing broadcasts or third-party contact imports. A query or comment alone does not grant permission for follow-up campaigns.
- **Existing website/CRM:** after an interested person chooses the secure assessment link and independently submits the ordinary enquiry form, Cloudflare records the genuine customer and optional Messenger campaign label. No Manychat API, paid CRM connector, permission to email marketing, access token or personal Messenger ID is required.

## Owner-only Facebook authorisation step — not skippable
1. Open [Manychat](https://manychat.com/) and select **Get started → Facebook Messenger** using your own authorised Facebook login. Use the **Free** plan.
2. From the Pages you administer, select **Energy With Mark** (Facebook Page ID `1205946702606091`) and approve the platform's standard requested permissions. **Do not share your password or 2FA code with ChatGPT.** Meta may still require verification for certain Page states; if documents, billing or paid authorisation are requested, **stop**, don't proceed or pay.
3. Confirm Manychat shows Messenger connected **to the correct Page**, not another business or personal account. If required, verify Facebook Page Settings → Messenger conversation routing / Advanced messaging; set Manychat only after checking existing automations to avoid competing responses. Do not deactivate the CRM or existing customer channels.
4. This one connection requires your direct OAuth approval. There is no installed Manychat connector or verified existing Manychat workspace in this ChatGPT environment; **the system must not claim it is connected before an authenticated readback and inbound test.**

Official references:
- https://help.manychat.com/en/articles/17742190-how-to-connect-facebook-to-manychat
- https://help.manychat.com/en/articles/17741989-how-to-build-a-manychat-automation
- https://help.manychat.com/en/articles/17742064-how-to-use-keywords-trigger-in-manychat
- https://help.manychat.com/en/articles/17742063-default-opt-in-and-opt-out-automations
- https://help.manychat.com/en/articles/17741932-can-t-connect-facebook-to-manychat

## Automation to create — EWM_FB_CHECK_FREE_V1

**Starting trigger:** Facebook Messenger → **User sends a message** → **Message is** `CHECK` (the exact keyword rather than a loose substring). Only run when the person messages the Page directly. Set the flow live **after** account authorisation and the test steps. The connection must not trigger from emails or external prospect lists.

**One immediate, helpful response (copy approved as pilot draft):**

> Hi! You're chatting with Energy With Mark. 👋
>
> A good first energy check is to look at **when** you use the most power and whether your plan charges different prices at different times. That helps when considering solar or batteries.
>
> Want personal advice? You can request a **free energy assessment** using the button below. There is no obligation to buy anything.
>
> Reply **STOP** to stop automated messages. Please don't send electricity bills or private account details in Messenger.

**Button label:** `Request my free assessment`

**Button URL (exact):**
`https://energywithmark.com.au/free-assessment/?request=assessment&utm_source=manychat&utm_medium=messenger&utm_campaign=fb_check_v1#enquire`

**Follow-up steps:** **None** in the pilot. One user-triggered message. No automatic promotional reminder, no message outside the normal platform messaging window, no lead list marketing, and no request for a bill in Messenger. Built-in Manychat `STOP`/`UNSUBSCRIBE` opt-out must remain enabled. For unrelated messages, do not automatically assume consent to the CHECK flow. Existing human inbox responses remain available.

**Optional later test only:** a Facebook public post with `Message CHECK` CTA. Do not activate until the Messenger automation is connected and tested. Comments and comment-triggered private replies are separate features with additional eligibility rules and should not be added to this first flow. Continue the existing approved link-free social caption programme in the meantime.

## Exactly how the existing CRM receives a lead

When someone clicks the Manychat button:
1. They visit the **existing** `/free-assessment/` website form. Its normal consent checkbox is still required, marketing opt-in stays independent and optional.
2. Only that voluntary form submission sends `social_referral:{utm_source:"manychat",utm_medium:"messenger",utm_campaign:"fb_check_v1"}`.
3. `/api/enquiries` checks a strict allowlist, saves the ordinary person/enquiry/opportunity records and one `public_enquiry_received` activity event containing `social_referral` evidence:
   `channel=facebook_messenger`, `provider=manychat`, `campaign=fb_check_v1`, `evidence_class=visitor_supplied_website_campaign_labels`, `provider_conversation_verified=false`, `consent_not_inferred=true`.
4. The existing customer CRM shows the activity as **“Website enquiry — visitor-reported Facebook Messenger CHECK campaign”**, and the opportunity enters the existing assessment and follow-up process.
5. No Facebook/Manychat profile ID, DM text, private conversation, access token or contact list is imported. A visitor-supplied UTM does **not** prove a platform conversation and does **not** authorise new direct marketing. CRM and Manychat remain separate inboxes on the free plan.

If the link is copied/shared by another visitor it may still carry the same broad label. The CRM correctly calls it **visitor-reported**; it does not count a verified provider-sourced conversion.

## Acceptance — no false production completion
- [ ] Owner authorises the correct Facebook Page in Manychat Free without payment/document-upload blockers.
- [ ] Exactly one Messenger keyword automation `CHECK` is live; `STOP` is active; no unrelated auto replies are disturbed.
- [ ] A consenting non-owner test Facebook profile messages `CHECK` and receives **one** intended reply. No repeated promotional follow-ups.
- [ ] Test user clicks **Request my free assessment**; website opens the correct form with broad campaign params.
- [ ] Test user chooses whether to submit legitimate contact details. Do **not** create fake customer records or use private DMs to collect power bills.
- [ ] For a permitted test submission, the CRM shows the correct ordinary enquiry, only the broad visitor-reported campaign label, and no marketing consent unless separately checked.
- [ ] The owner can respond using the existing CRM/customer workflow. A Messenger conversation itself is **not** falsely counted as a CRM enquiry.
- [ ] No subscription purchased; contacts stay within Manychat Free limits.

**Current status until the external OAuth/test is completed:** `awaiting_owner_facebook_authorisation`. CRM attribution code can deploy and be tested without an actual provider connection; the messaging automation cannot be activated from the backend and must not be described as live.
