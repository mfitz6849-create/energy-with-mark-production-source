# Homepage property cards — production-source repair, 31 October 2026

Issue reported by owner screenshots: the four cards rendered as enormous black house SVG elements and became vertically stacked. Root cause found in the HTML generated in the preceding route split: each `data-quick-property` value lacked its closing quote before `>`, causing the browser to misparse the surrounding tags and CSS selectors.

Repair: close the attribute properly for home, business, farm and community. No change to the gallery sprite, font, calculator, customer form, scripts, APIs, D1 or CRM logic. Add explicit quote-safe tests for all four full link tags; existing visual and funnel tests must be run before Ready is claimed.

Verification stages: source changes and structural checks are confirmed; external test execution and live Cloudflare release/readback need separate evidence. Prevent recurrence by requiring quoted attribute validation in the release checklist.