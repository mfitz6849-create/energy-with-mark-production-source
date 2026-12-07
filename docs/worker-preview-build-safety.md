# Follow-up Worker build and Preview safety (28 October 2026)

The integrated source previously set `npm run build` to `npm run verify`, a full repository
test sweep. Cloudflare Workers Builds commonly invokes the build script, so
unrelated tests or an unavailable test runner could prevent Worker preview
builds. The build script now does only a `wrangler deploy --dry-run` bundle
check and **does not** deploy. The comprehensive `npm run verify` command
remains available and MUST pass independently before production release.

Previously `npm run preview` applied D1 remote migrations automatically
before creating a Worker Preview. This is unsafe. It now first validates
the committed Preview/Production D1 config separation, then runs
`wrangler preview` with no D1 mutation.

**Important:** the source change does not prove or alter Cloudflare's
Settings > Build commands or the live Preview bindings. If Cloudflare's
Worker Build command is set explicitly to `npm run verify`, its
dashboard settings still need authorised owner review. Build and
Preview commands must not include D1 migrations or production deploys.

For migrations, use only the existing explicit manual isolated Preview gate
`.github/workflows/preview-d1-migrations.yml`, after the owner's
independent verification of the correct Cloudflare account and DB identity.
The Worker preview bindings and Pages Preview bindings are separate; one
does not establish the other.

No database command or Cloudflare build is executed by this commit.
