# Section 2 Customers — detailed calculator evidence assist (31 October 2026)

Owner-approved: customers should never be required to complete the advanced public calculator before seeking personal advice; deeper calculator inputs should support the owner's internal assessment only after the customer chooses to contact Mark.

Existing Production evidence foundations checked:
- Public /calculator/ supports optional detailed modelling and the same consent-based /free-assessment/ intake. Its outputs, when submitted, are sanitized by the /api/enquiries endpoint into enquiries.calculator_snapshot_json. Anonymous events are NOT linked as customer evidence.
- The owner-protected read-only /api/crm/assessment-brief?enquiry=<uuid> already reads that snapshot together with bill_documents and hash-linked selected owner-verified bill facts. ChatGPT external handoff requires an explicit separate handoff=chatgpt mode and customer permission; it is NOT invoked by this feature.
- The CRM Customers area shows the authoritative customer list and next actions, but previously did not offer an easy owner review of the detailed calculator evidence.

This release adds a single clear 'Review saved energy details' action for the selected real enquiry in /crm/customers/. It fetches the existing owner-only assessment brief on demand, checks returned enquiry UUID matches the selection, and shows customer-entered bill and usage data clearly marked unverified, evidence status (document count and selected field source review), and specific missing verification questions. All displayed fields are rendered with textContent and a strict allowlist, avoiding arbitrary customer HTML or private correspondence. No estimates, model computation, report approval, external sharing, automatic CRM writing or messages. No new API, database migration, external service, recurring expense or Worker change.

The existing 'Open the customer's original work and forms' button remains the path to perform bill review, report drafting, approval, follow-up and consented contact. This read-only view is preparation, not a completed assessment. Source-test and build evidence must be checked; live owner-session click, real records and In Use require owner-authorised verification.
