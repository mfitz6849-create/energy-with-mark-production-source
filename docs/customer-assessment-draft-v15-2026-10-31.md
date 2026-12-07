# Customers — internal assessment-draft preparation v15 (31 October 2026)

Owner-approved expert direction: simple public 60-Second Check and Free Assessment; optional detailed calculator; evidence and verified analysis behind the existing owner-only Customers CRM. No second app, API, external tools or subscriptions.

This source change extends the v14 Review saved energy details panel. Three visual indicators distinguish the presence of a source bill, existence of owner-review records for selected bill fields, and unverified customer-entered calculator answers. Only when the exact enquiry has an original source document and at least one source-linked owner bill review, is active, and has neither an identity hold nor a do-not-contact flag does the owner see Prepare a private assessment draft with figures I've checked.

The draft form deliberately does not autofill financial figures from the unverified public calculator. The owner enters annual cost, proposed system size, optional battery size, low/high annual savings and installed price, evidence note, assumptions, qualified advice and explicitly confirms personal owner review. The already-existing CRM assessment-draft module validates the numbers and produces the existing three-page illustrated internal print draft in a new tab. No server POST, database write, third-party data transfer, email, automatic approval or delivery.

Security: strict selected-enquiry UUID matches the loaded brief, source/state eligibility is rechecked at submit, data is shown via textContent, selection and list refresh clear stale state and form, and report opening is user-initiated. Existing owner-protected read-only source and original manual owner review remain canonical. A generated draft is not an approved customer assessment or installer quote.

Verification needed: Cloudflare Pages Production deployment success, authenticated owner view, proof that a reviewed real case permits draft opening and cases without source review stay blocked. Real report return, approval, delivery, CRM status and repeatability are separate workflows, not claimed complete. Never use fictitious production customers or send messages to test.
Bill storage permission must also be explicitly recorded as true before the optional numeric draft is available. The bill has to be source-linked, with at least selected source fields checked.
