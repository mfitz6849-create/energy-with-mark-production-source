# Read-only Cloudflare Pages Preview readiness diagnostic

Cloudflare Pages deploys the integrated source automatically, but a successful
build does not prove the Preview D1 binding is separate from Production.

Use **GET /api/preview-readiness** at the integration branch Preview URL.
This is the ONLY API route exempt from the fail-closed Preview database
isolation middleware. It cannot change a customer record, read customer rows,
send mail, create calendar appointments or alter migrations. On a Production
hostname this route returns 404.

HTTP 503 means Preview cannot be used for customer tests. The status field
indicates why:
- preview_configuration_not_verified: correct Preview-only variable not set;
  the diagnostic does not query D1.
- preview_database_identity_not_verified: the isolated D1 identity marker
  cannot be verified; no migration query is attempted.
- migration_history_unavailable: Wrangler's migration history cannot be read.
- preview_migrations_not_ready: the exact approved 26-migration history is
  absent or has diverged.
- preview_schema_incomplete / preview_schema_unavailable: essential CRM
  tables and the owner availability index have not been established.
- ready_for_isolated_testing: expected variable, database marker, exact
  migrations and essential schema are consistent.

HTTP 200 only establishes structural readiness for isolated testing, NOT
owner Access, email, customer workflow, API correctness or Production status.
No internal IDs, credentials or customer data are exposed by the endpoint.

Before setting up the identity marker, the account owner must independently
inspect the correct Cloudflare Pages Preview settings and verify that DB
points to isolated ewm-business-crm-preview (not Production). Follow
docs/preview-pages-binding-gate.md and the guarded manual Preview migration
workflow. Never write the identity marker to the Production database.

Do not enter authentication secrets in GitHub issues, code or chat.
