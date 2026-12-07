## 31 October 2026 prelaunch addendum: saved outreach signature protection

The Find More Customers preparation API now writes the approved plain-text signature into newly prepared held marketing drafts BEFORE computing the owner-review body SHA-256. API response shows the same signed body that is stored. This protects future sends even if the scheduled Worker Production continues running an older implementation, because that Worker reads the persisted signed body. The Worker source also appends the signature once for older persisted text, but that part still requires a separately verified Worker Production deployment.

Explicit draft release now rejects an older held draft if applying the approved signature would alter its stored text. It remains held; a freshly prepared approved signed draft must be created instead, rather than silently modifying a fingerprinted owner-approved message.

CRM re-engagement follow-ups generated in the owner Pages API now store signed body and body SHA-256 together. This does not change the requirement for lawful permission, role relevance, source evidence, owner review, duplicate suppression, cancellation or valid unsubscribe URLs. Neither pathway is activated or sent by this source change.

Previously review_ready or scheduled drafts cannot be proven signed via static source and must be inspected in the authorised Production CRM before promoting. Mass outreach stays on hold until that review, real Lark Sent evidence, and the separate scheduled Worker Production release are verified.