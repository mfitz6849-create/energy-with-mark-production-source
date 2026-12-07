# Energy With Mark — Customers: next-action-first release

Date: Saturday 31 October 2026 (Australia/Melbourne)

## Design
- One selected customer's next action appears first, with why, saved due date, independently checked assessment progress when available, restriction/identity warnings and a direct link to the same enquiry's original action.
- Evidence, bill figures, internal drafts, formal report readback, recommendations and history remain retained in a collapsed details section.
- An owner selecting a customer automatically starts the **existing read-only** authenticated assessment-brief check; it never initiates ChatGPT handoff, approves a report, contacts a customer or writes the CRM.
- Existing identity, do-not-contact, exact bill source hashes, annual amount confirmations, consent and formal PDF delivery evidence remain unchanged.

## Verification
- 19 targeted source/safety checks, four pure customer guidance scenarios, JavaScript parsing and HTML tag-balance check passed. Native test runner and signed-in owner acceptance must be checked independently.
- No database migration, new paid service, provider send, Calendar change or customer state mutation is included.
- Production branch moved using a non-force update; do not equate a successful build with confirmed real customer usage.

## Next
- Inspect the owner Customers page with a current customer and verify the next task, preserved contact hold, evidence readback and optional details panel. Then continue simplification of Proposals and customer follow-up controls using the existing one-decision standard.
