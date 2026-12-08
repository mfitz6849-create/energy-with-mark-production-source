# Apply the isolated Preview database migrations

This guide targets only the empty Cloudflare D1 database `ewm-business-crm-preview` (ID `8ba3fbec-45bf-4944-be51-ad9df301dd1d`). Its Wrangler config contains no Production database ID. Do not replace the explicit `--config` argument below.

Run from the repository root in an authenticated Wrangler environment:

```powershell
node .github/scripts/validate-preview-d1.mjs --prepare
npx wrangler d1 migrations list ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc
npx wrangler d1 migrations apply ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc
npx wrangler d1 migrations list ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc
npx wrangler d1 execute ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc --command "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
```

The local preparation verifies all 37 original SQL file hashes and creates a separate directory of exactly the 26 reviewed Preview migrations. Altered or extra files are refused. No SQL runs during preparation. Any separately authorised Preview apply must use only that directory, never the shared production migration directory. Confirm exactly 26 recorded migration names.

These schema migrations contain no customer import. The commands do not query or change Production.
