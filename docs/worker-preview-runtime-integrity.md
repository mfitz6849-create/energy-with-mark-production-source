# Follow-up Worker Preview runtime isolation

Workers Preview runtime execution is distinct from Cloudflare Pages Preview.

This branch adds an explicit Preview variable under the Worker Wrangler
`previews.vars` section and uses `wrangler preview --ignore-base-config`
after local binding validation, so the Preview cannot silently inherit
Cloudflare dashboard Preview Base settings that were never reviewed.

Preview fetch requests fail closed with HTTP 503 until `EWM_WORKER_PREVIEW`
identifies the isolated Preview AND the bound D1 database contains the
Preview-only identity marker and a 26-entry migration-history endpoint.
This route does not read any customer rows or send messages.
For the current Workers.dev Preview host naming pattern, an absent
Preview flag also blocks requests before touching D1.

The Worker scheduled handler explicitly does nothing when the Preview flag
is set; Cloudflare does not ordinarily run Preview Cron Triggers anyway.
Production continues using its existing D1 binding and scheduled handler.

**Important:** the Worker runtime check verifies the marker and length/first/
last migration names only, not all 26 exact filenames or every index. The
Pages Preview readiness endpoint remains the stricter full-schema gate.
This is source review/test evidence, NOT validation of the Cloudflare
account's actual runtime settings. If a custom Worker Preview domain
is configured, ensure the Preview flag is present and inspect the
actual bindings in the authorised Cloudflare account.

Ignoring Base configuration may omit Preview secrets; that is intentional
until those Preview-only secrets are reviewed and securely configured.
Do not point Lark Mail or other outbound credentials at live customer data
in Preview.

No Preview deployment command, database migration or Production code path
was invoked by this source commit.
