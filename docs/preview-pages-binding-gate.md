# Pages Preview database isolation gate

The application deploys automatically as a Cloudflare Pages Preview, but deployment
success alone does not verify that its D1 binding is separate from Production.

This branch adds functions/api/_middleware.js. All API calls made on a branch
Preview hostname are denied with HTTP 503 until the Preview runtime variable
EWM_PREVIEW_DATABASE_ID matches the expected isolated database ID AND the
database actually bound at env.DB contains a Preview-only identity marker.
Static website assets remain viewable. Canonical Production hosts are unchanged.

Owner-only manual activation steps — not performed by this commit:
1. In the correct Cloudflare account, open project energy-with-mark-business.
   Under Settings / Bindings, verify Preview DB is ewm-business-crm-preview
   with ID 8ba3fbec-45bf-4944-be51-ad9df301dd1d, NOT Production
   ewm-business-crm with ID ea90fda8-560e-470b-bda5-97aabb56af51.
2. Apply the 26 reviewed migrations to Preview only, via the guarded,
   manually invoked preview-d1-migrations workflow, after owner verification.
3. Against the independently verified Preview DB ONLY, create the marker:
   CREATE TABLE IF NOT EXISTS ewm_preview_environment_identity
   (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   INSERT INTO ewm_preview_environment_identity (key,value)
   VALUES ('database_id','8ba3fbec-45bf-4944-be51-ad9df301dd1d')
   ON CONFLICT(key) DO UPDATE SET value=excluded.value;
   This marker is deliberately NOT in any Production migration.
4. In the Preview environment variables only, set EWM_PREVIEW_DATABASE_ID
   to 8ba3fbec-45bf-4944-be51-ad9df301dd1d and redeploy the branch.
5. Check /api/health using the authorised owner session. Refuse to run
   fictional customer tests unless the marker is read successfully and
   all required migrations and customer-service checks pass.

Do NOT write the marker to Production. No database is changed by this commit.
Do not send customer emails or Calendar invitations when testing Preview.
