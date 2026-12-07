# Apply the isolated Preview database migrations

This guide targets only the empty Cloudflare D1 database `ewm-business-crm-preview` (ID `8ba3fbec-45bf-4944-be51-ad9df301dd1d`). Its Wrangler config contains no Production database ID. Do not replace the explicit `--config` argument below.

Run from the repository root in an authenticated Wrangler environment:

```powershell
npx wrangler d1 migrations list ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc
npx wrangler d1 migrations apply ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc
npx wrangler d1 migrations list ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc
npx wrangler d1 execute ewm-business-crm-preview --remote --config workers/energy-with-mark-follow-up/wrangler.preview-migrations.jsonc --command "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
```

The apply step runs the checked-in migration files in order against Preview only. Confirm the final list shows every migration in `/migrations` as applied and the read-only query lists the resulting tables. Do not use the Worker’s ordinary `wrangler.jsonc` for migrations: its top-level D1 binding points at Production.

These schema migrations contain no customer import. The commands do not query or change Production.
