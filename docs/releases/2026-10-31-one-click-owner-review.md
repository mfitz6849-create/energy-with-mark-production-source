# Energy With Mark — One-click Owner Review Release (31 October 2026)

Production source `clean-slate-pages` now contains the new simple review workflow.

The everyday Social Media > Review posts screen replaces three separate video/caption/QA stages with one responsive video card. One click approves the exact finished MP4 video plus four source-caption versions. `Request changes` takes plain-language feedback. Previous separate approvals are recognised so the owner is not required to repeat approvals. Existing technical detail is preserved under All tools, and existing final rights and provider workflows remain intact.

Security controls: signed-in Cloudflare Access owner-only request; same-origin POST; bounded body; current source-version and stored R2 metadata SHA; exact caption bundle digest; known visual hold and erroneous brand concept block; immutable private R2 audit; no automated rights/scheduling/publication.

Checks: 24 source-level checks passed, three owner-screen scripts successfully syntax-checked. Cloudflare build and owner-authenticated runtime review must be independently verified; do not infer operation from source changes. Nothing is scheduled or published by this feature.

System-wide follow-on design documented in `docs/design/owner-one-decision-standard-2026-10-31.md`. This release implements the Social Media owner review only, not all 12 sections.
