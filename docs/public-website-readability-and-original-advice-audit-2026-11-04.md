# Energy With Mark — Public Website Readability and Original Advice Audit
Date: 4 November 2026.
Scope: All **76 canonical public pages** included in the Production sitemap at the time of the audit: **68 energy guides**, Resources hub, homepage, Energy Check, Detailed Calculator, About, Our Process, Free Assessment and Privacy. Also reviewed the **noindex customer utility pages** /progress/ and /bill-upload/. The private CRM was not part of the public content audit.

## Findings and changes
- Confirmed every sitemap URL maps to an actual HTML page in the Production repository, and the public sitemap has no CRM, API, progress or bill-upload URLs.
- Read the main page headings, introductory paragraphs and guide structures in all 68 guides; inspected full first-page customer copy and the supporting sections as relevant.
- **49 standard guides:** added distinct property- and topic-specific practical advice before their existing common questions, with evidence-sensitive caveats. Examples: compare two solar system sizes; check night-time load before buying a battery; compare club schedules with generation; confirm leased roof and ownership rights; safeguard food temperatures, veterinary welfare and workplace ventilation; compare farm pump water delivery instead of only equipment price. These notes do not claim past customer outcomes, precise savings or programme eligibility.
- **13 recently written national incentive guides:** retained the unique practical decision guidance and corrected introductions from the earlier dedicated release. Did not add repetitive passages to them.
- **6 developed editorial guides:** bakery-energy, business-energy, mechanical-workshop-energy, cold-storage-refrigeration-energy, understand-your-bill and the original Victoria/NSW rebate guide already have detailed customer-oriented advice. Preserved their layouts and sources rather than inserting another formulaic advice panel.
- **Customer pages:** added a short first-person battery assessment example to Our Process; clarified that a visitor can ask a question before finding the bill on Free Assessment; defined PVGIS in plain English on Energy Check and Detailed Calculator.
- **Homepage, Resources hub, About and Privacy:** reviewed; existing content already explains the Australia-wide scope and the personal advice service. The homepage already links directly to the national incentives hub from the prior release. Did not overwrite the approved biography or modify legal/privacy policy without a reason.
- **Private utility pages:** Progress and Bill Upload remained unchanged; their instructions and privacy controls are important to preserve.
- The repeated promotional paragraph was removed from each new practical guide section; existing end-of-guide assessment links remain.

## Safety and readability rules
Plain Australian English, short sentences, useful specific checks, appropriate specialist referrals for safety-related decisions. Do not invent testimonials, customer case studies, savings figures, government eligibility or installation capacity. Do not state that a guide has been indexed merely because it is crawlable or published.
No changed canonical routes, sitemap entries, robots restrictions, customer data, API endpoints or analytics consent rules. No new paid services.

## Verification
The regression test `.github/tests/public-readability-advice.test.mjs` checks all 76 sitemap paths, all 68 guides, unique content on 49 standard guides, the 13 specialised incentive guides, and the unchanged private URL restrictions.
The normal public calculator and incentive CI workflow runs that test for these changes. Verify the exact Cloudflare Production deployment and inspect real custom-domain pages before acceptance.

## Remaining limitations
This is a **source-and-structure editorial audit**, not a formal readability-grade certification or evidence of actual search indexing. Rendering on the live custom domain and manual phone/tablet testing should be distinguished from source checks and Cloudflare build status. Government programme facts must continue through the existing scheduled verification and source review; no new programme eligibility claims were introduced.
