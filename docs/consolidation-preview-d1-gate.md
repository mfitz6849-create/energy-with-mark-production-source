# Preview-only consolidation migration gate — 28 October 2026

This source is only on the draft integration branch. No Cloudflare migration was executed.

- Source of truth: the `/migrations` directory in `integration/one-system-20261028`.
- Exactly **26** reviewed filenames are required, 0001–0026 with unique numbering.
- The 0022 migration remains anonymous analytics; owner unavailable-time schema is migration 0026.
- Database name `ewm-business-crm-preview`, ID `8ba3fbec-45bf-4944-be51-ad9df301dd1d`.
- Production database `ewm-business-crm`, ID `ea90fda8-560e-470b-bda5-97aabb56af51`, is explicitly rejected.
- Workflow is **manual-only** and restricted to the integration branch. Default `validate_only` mode checks source/configuration and does not use Cloudflare credentials.
- Explicit `apply_preview` requires entering the Preview database name, a correctly scoped Cloudflare token, the `preview-d1` environment, and GitHub-hosted Actions runner access. It verifies account/DB identity and existing history prefix before any SQL.
- The current GitHub Actions runner issue must be resolved before relying on this workflow; no successful run is claimed.
- The prior Cloudflare account access was under an older owner identity. The correct authorised Cloudflare account and credentials must be confirmed before any owner-controlled apply or deployment. Do not create or enter tokens in chat.
- Migration writes are **not** authorised by this code commit. An explicit manual workflow invocation and proper account access are required.
- After any future Preview migration, verify source commit, schema, CRM, website intake and follow-up Worker independently; never infer Production readiness from Preview schema.
