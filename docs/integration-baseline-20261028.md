# One-system consolidation baseline — 28 October 2026

This branch is an integration candidate, not production.

- Canonical release branch: clean-slate-pages.
- Starting point: integrated PR #107 head 29a800024d7f4792ecafe8f7b6639258aad02426 (Sections 1–5, 9, partial 10).
- Older Section 10 PR #95 diverged from PR #107. Its read-only Today summary API and two policy helpers, missing from PR #107, are imported here.
- New route is owner-protected and makes no D1 updates, outbound sends or Calendar changes.
- Source contract tests and CI gate were added, but results must be checked against this exact commit.
- Remaining PR #95 owner absence and free/busy features cannot be blindly copied: migration 0022 is already used for another purpose in the integrated source.
- Main-only Worker changes require separate line-by-line reconciliation.
- Do not deploy, change D1 or claim Ready/In Use/Operational until authentic production evidence exists.

Next: reconcile remaining Today UI, owner-unavailability migration, and main-only Worker changes before broader integration and production testing.
