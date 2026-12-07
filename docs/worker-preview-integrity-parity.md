# Worker Preview database integrity parity
The follow-up Worker Preview now validates the **same exact ordered 26 migration filenames**
as the canonical Cloudflare Pages Preview, importing the shared source manifest from
`functions/preview-readiness-policy.mjs`. It also requires the five core CRM/owner
availability tables and the owner availability index to exist. A missing or reordered
middle migration and an altered or missing schema now fail closed before any
Worker health read can continue.

The Worker still requires its isolated Preview runtime flag, a D1-local
identity marker and the guarded Worker Preview hostname. Production
has no new database check or migration and retains its existing behavior.

The Worker test runner now executes
`.github/tests/worker-preview-runtime-integrity.test.mjs`, including
tampered-middle-migration, reordered-migration and incomplete-schema cases.
A green Cloudflare Worker build demonstrates these source tests ran under
the configured build; it does NOT independently establish the live Preview
binding, schema, authentication, or end-to-end customer workflows.

No Production database, Preview database, secrets or external messages
are changed by this code commit.
