# About Mark portrait and sprintcar caption repair — 31 October 2026

Owner screenshot showed blurry/uncanny About-page hero portrait. Root cause: /about/ was using /assets/brand/mark-angled.webp, a 240 × 237 WebP (~6.7 KB). Replaced that display with the existing original high-resolution genuine owner portrait /assets/brand/mark-front.webp (750 × 938; ~90 KB) already successfully in use on the homepage. The new About-only CSS respects portrait aspect ratio, transparency, bottom alignment and mobile width, with no enlargement of a tiny headshot. Real original photography preferred for customer trust and accuracy over a newly generated likeness. OpenGraph image and Person structured-data image switched to match.

Owner clarified yellow #96: this was the car in which he began racing, still running roughly 25 years later. Updated exactly the yellow car caption and left blue #96 personally built-from-chassis claim and all other original photos untouched.

Changes restricted to the About page, its stylesheet and appropriate regression tests. No CRM, calculator, consent, routes, D1 or scheduled Worker changes. Confirm Cloudflare Production published commit and real mobile/desktop images before fully accepting.
