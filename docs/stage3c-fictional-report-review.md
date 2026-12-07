# Stage 3C — pinned fictional report and internal owner review

This Preview-only stage uses the Stage 3B fictional enquiry and existing consented handoff. It is a simulated artifact, not an AI return, bill-backed assessment, approval or delivery.

Independent default-off switch: `EWM_PREVIEW_STAGE3C_REPORT_REVIEW=enabled`.
Prior switches must remain disabled. Only same-origin POSTs to assessment-report and assessment-review are considered. Underlying handlers independently require signed owner Access and retain consent, late-evidence, handoff/PDF integrity and duplicate checks.

- Exact enquiry: `027f12f1-54e6-4f1e-a4c1-4b5f2ebf6224`.
- Exact handoff: `facb10f0-121a-47bc-abb7-2d796abb53b1`.
- Handoff hash: `021d6a2b50c823429e4067b2a0751a4871b5c359403f136a321293fdd7d90190`.
- PDF: `crm/fixtures/stage3c-fictional-report.pdf`, exactly 3417 bytes, SHA-256 `48b13d3f2c99b7c2ceffdcf5175fd0bc7e0563b004dc4f5f2a65c8d338f217ca`.
- Manifest: `crm/fixtures/stage3c-fictional-manifest.json`, raw-byte SHA-256 `fb66345450575d6ecdd335d565eab2d2a331be4b25d9e0301bd8e05d553bdf23`; canonical JSON SHA-256 `c1eb2244099e18d17764975db354eae2b5c84e2d4664d462236966f28a68a96c`.

PDF was rendered and visually reviewed before opening the flag. Its only page says FICTIONAL PREVIEW TEST — NOT A CUSTOMER ASSESSMENT — NOT FOR DELIVERY at top and bottom. It contains no bill facts, numerical outcomes or pricing. Manifest explicitly states unknown/unverified answers, no-change and limited/defer cases, safe evidence requests and no actual AI return. Git attributes preserve exact fixture bytes.

The gate verifies D1 fictional identity, latest scope/version-valid opt-in, original handoff hash and absence of later evidence. Multipart must contain exactly four fields, no duplicates, a PDF matching the pinned digest and exact manifest bytes. A name, banner or PDF header alone cannot qualify. Stored reports get a SYNTHETIC filename and a synthetic audit marker.

Review requires the same pinned report content and identity/consent checks. Exactly one hold with `EWM STAGE3C FICTIONAL TEST ONLY - HOLD FOR EVIDENCE`, then one request_revision with `EWM STAGE3C FICTIONAL TEST ONLY - REQUEST REVISION`, are permitted. No approval route, provider action or general report GET is opened.

Owner Preview control: `/crm/preview-report-test`. It sends only fixed artifacts or explicitly invalid variants for negative tests. This does not bypass the normal endpoints or authentication.

Acceptance must capture full before/after original rows, HTTP 201, duplicate 409, hold owner_review and revision rejected, exactly three internal audit additions, no sends and no report approval. Close the switch, redeploy, test both POST denials and remove enabled snapshots. Never progress automatically to delivery or proposals.

## 28 October 2026 — owner-guided Preview closeout checkpoint

The owner showed the actual **Cloudflare Pages Preview** settings with `EWM_PREVIEW_STAGE3C_REPORT_REVIEW=disabled` and all earlier temporary Preview flags disabled. This is a *settings screenshot*, not yet proof of a new disabled deployment.

The fixed fictional artifact was confirmed present in Preview as report `7233253d-204f-4fbe-82a2-a4f0b942a14e`, even though its initial upload returned unexpected HTTP 503. One owner-authenticated `hold` returned HTTP 200 (`owner_review`), followed by one `request_revision` returning HTTP 200 (`rejected`). No actual customer communication was requested or performed. The unexpected successful write despite HTTP 503 is a **release-blocking response-integrity defect**, and before/after D1 audit and byte-preservation checks remain outstanding. Do not reupload or attempt Hold/Revision again on that fixture.

This documentation-only integration-branch commit exists to trigger fresh **Preview branch** deployment of the now-disabled Stage 3C setting; it does not alter application code, modify D1, apply migrations, authorise provider egress or merge Production. Confirm Cloudflare Pages Preview build on this exact commit, verify the disabled deployment's `/api/health` source SHA, then check the fixed test page no longer permits either report upload or review; if an older enabled deployment is still publicly reachable, remove that snapshot. Only afterward diagnose the upload false-negative with isolated read-only evidence.
