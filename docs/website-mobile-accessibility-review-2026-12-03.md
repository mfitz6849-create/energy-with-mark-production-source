# Mobile accessibility and page review

3 December 2026, Melbourne time. This record supplements the [implementation register](website-implementation-register-2026-12-02.csv) and the [production acceptance record](website-acceptance-2026-12-03.md).

## Mobile and accessibility coverage

- The live sitemap contained 78 pages. All 78 were checked in Chromium at a measured 391 × 844 CSS pixel viewport. No page showed document-level horizontal overflow. Each had one main landmark and one H1. The source and rendered-element checks found no visible images without an alt attribute and no empty visible H1–H3 elements.
- The homepage, Quick Check, Free Assessment, How It Works, calculator, Privacy, About, Knowledge Hub, business overview, sporting-club grants and manufacturing guide were each checked across ten measured CSS widths. The widths were 320, 375, 389, 391, 429, 562, 768, 1,024, 1,440 and 1,920 pixels. The 389/391 and 429 samples reflect the available viewport increments. The 1,024 pixel sample used a landscape viewport. These 110 checks found no document-level horizontal overflow.
- Chromium's accessibility tree was inspected on all 78 pages. It showed a main landmark and an H1 on every page and exposed an unnamed textbox on Free Assessment. The server-side anti-spam field was retained in the submitted form and moved inside a hidden wrapper. The Privacy page gained a keyboard skip link.
- At 320 px, the visible buttons, button-style links, form fields other than checkbox and radio controls, and expandable summary elements were sampled on eight representative routes. None of the measured controls had a dimension below 24 CSS pixels. This sample did not assess every adjacent link or hit area.
- Keyboard submission of Quick Check showed the progress message and the result in its polite status region. The test case used a fictional quarterly bill of $450, which appeared in the accessibility tree as $1,800 a year.
- The emulator and Chromium accessibility tree support the recorded reflow and screen-reader-facing findings. Spoken output in VoiceOver, TalkBack, NVDA or Narrator and the complete focus-order and contrast review remain unverified. Successful enquiry and upload announcements require a controlled production submission.

## Production retest

- The live health endpoint confirmed release `pages-fab199678b80` with the database reachable and CRM schemas ready. The release includes the accessibility fixes and incentive pathways. [Live health](https://energywithmark.com.au/api/health)
- A second sweep ran 156 route and viewport combinations across all 78 pages at 320 × 640 and 391 × 844. No unnamed buttons, links, text fields, selects or checkboxes appeared in the Chromium accessibility snapshots. Every tested main element was the focusable skip-link target.
- The sweep found a two-pixel document overflow and 133 pixels of clipped hero content in the electricity bill guide at 320 px. The bill guide panels now stack on narrow screens. The corrected page was verified at 320 and 391 px with zero document and hero overflow. At 768 px the panels stacked, and at 1,024 px the desktop two-column layout remained in place.
- The homepage primary action moved from 664 to 451 CSS pixels from the top at 320 px. Enter on Skip to content moved active focus to the main landmark on the homepage, Privacy, Free Assessment, a business guide and the national rebates hub.
- The Free Assessment anti-spam input had zero visible rectangles and was absent from the accessibility tree. Each of the eight new jurisdiction panels appeared on its ordinary production URL at 320 px, with zero document-level overflow. The national hub placed its state selection ahead of detailed support types.

## Changed pages

- The homepage introduces Mark in fewer lines and puts the main customer actions before the additional service explanation.
- Free Assessment hides the anti-spam field visually and from assistive technology. Privacy offers a skip link. All 78 sitemap pages now move keyboard focus to the main landmark when their skip link is activated.
- NSW, Victoria, Queensland, Western Australia, South Australia, Tasmania, ACT and NT now use property- or applicant-specific opening panels with dated source links. The panels distinguish separate purchase, VPP, business, rental, loan or former-programme pathways where relevant.
- The manufacturing guide explains which interval readings to use for day shifts, night shifts and shutdowns. The commercial battery guide illustrates the difference between energy capacity and power output. The business and workshop guides link straight to the relevant decision guides.

## Page-by-page evidence

The page inventory below records the 391 px screen-reader-facing and reflow sweep and the content sections identified in the audited source. A section title establishes that the content exists. Detailed numbers, factual claims, contrast and interaction behaviour require their applicable checks in the original register.

| Page | 391 px reflow | Chromium accessibility tree | Decision or content found |
|---|---|---|---|
| [/](https://energywithmark.com.au/) | No overflow | Main and H1 exposed | Energy advice for every property. |
| [/energy-check/](https://energywithmark.com.au/energy-check/) | No overflow | Main and H1 exposed | Prefer a personal review? |
| [/free-assessment/](https://energywithmark.com.au/free-assessment/) | No overflow | Anti-spam textbox hidden and verified | How it works |
| [/how-it-works/](https://energywithmark.com.au/how-it-works/) | No overflow | Main and H1 exposed | Here's how we get started. |
| [/calculator/](https://energywithmark.com.au/calculator/) | No overflow | Main and H1 exposed | Want Mark to check your numbers? |
| [/privacy/](https://energywithmark.com.au/privacy/) | No overflow | Main and H1 exposed | Questions about your details? |
| [/about/](https://energywithmark.com.au/about/) | No overflow | Main and H1 exposed | What I've learned along the way. |
| [/learn/](https://energywithmark.com.au/learn/) | No overflow | Main and H1 exposed | Find solar, battery and energy support in your state. |
| [/learn/business-energy/](https://energywithmark.com.au/learn/business-energy/) | No overflow | Main and H1 exposed | A week in three workplaces |
| [/learn/bakery-energy/](https://energywithmark.com.au/learn/bakery-energy/) | No overflow | Main and H1 exposed | Follow an oven through the first bake |
| [/learn/mechanical-workshop-energy/](https://energywithmark.com.au/learn/mechanical-workshop-energy/) | No overflow | Main and H1 exposed | Map one workshop shift |
| [/learn/cold-storage-refrigeration-energy/](https://energywithmark.com.au/learn/cold-storage-refrigeration-energy/) | No overflow | Main and H1 exposed | Four observations for the refrigeration log |
| [/learn/understand-your-bill/](https://energywithmark.com.au/learn/understand-your-bill/) | No overflow | Main and H1 exposed | Six lines on a fictional electricity bill |
| [/learn/farm-irrigation-pump-energy/](https://energywithmark.com.au/learn/farm-irrigation-pump-energy/) | No overflow | Main and H1 exposed | Compare irrigation seasons |
| [/learn/sporting-club-energy/](https://energywithmark.com.au/learn/sporting-club-energy/) | No overflow | Main and H1 exposed | Put fixtures beside the meter |
| [/learn/cafe-restaurant-energy/](https://energywithmark.com.au/learn/cafe-restaurant-energy/) | No overflow | Main and H1 exposed | A café through one trading day |
| [/learn/should-i-buy-home-battery/](https://energywithmark.com.au/learn/should-i-buy-home-battery/) | No overflow | Main and H1 exposed | When does your home buy power? |
| [/learn/solar-quotes-compare/](https://energywithmark.com.au/learn/solar-quotes-compare/) | No overflow | Main and H1 exposed | Two fictional battery quotes |
| [/learn/is-solar-worth-it-home/](https://energywithmark.com.au/learn/is-solar-worth-it-home/) | No overflow | Main and H1 exposed | Two homes with the same annual use |
| [/learn/what-size-solar-system/](https://energywithmark.com.au/learn/what-size-solar-system/) | No overflow | Main and H1 exposed | Compare two seasons on the same roof |
| [/learn/battery-backup-blackouts/](https://energywithmark.com.au/learn/battery-backup-blackouts/) | No overflow | Main and H1 exposed | What changes when the grid goes down? |
| [/learn/high-electricity-bill-with-solar/](https://energywithmark.com.au/learn/high-electricity-bill-with-solar/) | No overflow | Main and H1 exposed | Trace a high bill with solar |
| [/learn/business-demand-charges/](https://energywithmark.com.au/learn/business-demand-charges/) | No overflow | Main and H1 exposed | Two machines in a 30-minute billing interval |
| [/learn/solar-panel-direction-shading/](https://energywithmark.com.au/learn/solar-panel-direction-shading/) | No overflow | Main and H1 exposed | Which part of the day gets the sun? |
| [/learn/solar-with-electric-vehicle/](https://energywithmark.com.au/learn/solar-with-electric-vehicle/) | No overflow | Main and H1 exposed | When is the car plugged in? |
| [/learn/solar-for-home-office/](https://energywithmark.com.au/learn/solar-for-home-office/) | No overflow | Main and H1 exposed | A fictional five-day working week |
| [/learn/solar-system-low-output/](https://energywithmark.com.au/learn/solar-system-low-output/) | No overflow | Main and H1 exposed | Check a drop in generation from the ground |
| [/learn/solar-for-older-roofs/](https://energywithmark.com.au/learn/solar-for-older-roofs/) | No overflow | Main and H1 exposed | Who checks an older roof? |
| [/learn/battery-size-for-home/](https://energywithmark.com.au/learn/battery-size-for-home/) | No overflow | Main and H1 exposed | Energy capacity and power output |
| [/learn/battery-for-existing-solar/](https://energywithmark.com.au/learn/battery-for-existing-solar/) | No overflow | Main and H1 exposed | Four checks before adding storage |
| [/learn/solar-battery-payback/](https://energywithmark.com.au/learn/solar-battery-payback/) | No overflow | Main and H1 exposed | The same battery under two tariffs |
| [/learn/virtual-power-plants/](https://energywithmark.com.au/learn/virtual-power-plants/) | No overflow | Main and H1 exposed | Read both sides of the VPP offer |
| [/learn/battery-safety-installation/](https://energywithmark.com.au/learn/battery-safety-installation/) | No overflow | Main and H1 exposed | Questions to take to a battery installer |
| [/learn/home-battery-vs-load-shifting/](https://energywithmark.com.au/learn/home-battery-vs-load-shifting/) | No overflow | Main and H1 exposed | One load, two ways to supply it |
| [/learn/smart-meter-data/](https://energywithmark.com.au/learn/smart-meter-data/) | No overflow | Main and H1 exposed | Read three fictional meter intervals |
| [/learn/flat-rate-vs-time-of-use/](https://energywithmark.com.au/learn/flat-rate-vs-time-of-use/) | No overflow | Main and H1 exposed | One day under two fictional plans |
| [/learn/controlled-load-hot-water/](https://energywithmark.com.au/learn/controlled-load-hot-water/) | No overflow | Main and H1 exposed | Follow a controlled-load line on a fictional bill |
| [/learn/compare-electricity-plans-vic-nsw/](https://energywithmark.com.au/learn/compare-electricity-plans-vic-nsw/) | No overflow | Main and H1 exposed | Compare an offer in your state |
| [/learn/business-energy-audit-first-steps/](https://energywithmark.com.au/learn/business-energy-audit-first-steps/) | No overflow | Main and H1 exposed | What to gather for a business review |
| [/learn/pub-hotel-energy/](https://energywithmark.com.au/learn/pub-hotel-energy/) | No overflow | Main and H1 exposed | Trading and room occupancy |
| [/learn/retail-shop-air-conditioning-energy/](https://energywithmark.com.au/learn/retail-shop-air-conditioning-energy/) | No overflow | Main and H1 exposed | Cooling and tenancy decisions |
| [/learn/supermarket-display-fridges-energy/](https://energywithmark.com.au/learn/supermarket-display-fridges-energy/) | No overflow | Main and H1 exposed | Four observations around a display cabinet |
| [/learn/laundromat-energy/](https://energywithmark.com.au/learn/laundromat-energy/) | No overflow | Main and H1 exposed | Two fictional laundry shifts |
| [/learn/welding-fabrication-energy/](https://energywithmark.com.au/learn/welding-fabrication-energy/) | No overflow | Main and H1 exposed | Read the meter alongside the job sheet |
| [/learn/childcare-energy/](https://energywithmark.com.au/learn/childcare-energy/) | No overflow | Main and H1 exposed | Energy use across a childcare day |
| [/learn/church-energy/](https://energywithmark.com.au/learn/church-energy/) | No overflow | Main and H1 exposed | A week of intermittent use |
| [/learn/school-energy/](https://energywithmark.com.au/learn/school-energy/) | No overflow | Main and H1 exposed | Three school operating periods |
| [/learn/community-facility-energy/](https://energywithmark.com.au/learn/community-facility-energy/) | No overflow | Main and H1 exposed | Who can act on a community facility bill? |
| [/learn/hairdresser-salon-electricity/](https://energywithmark.com.au/learn/hairdresser-salon-electricity/) | No overflow | Main and H1 exposed | A salon’s appointment day |
| [/learn/dairy-shed-electricity/](https://energywithmark.com.au/learn/dairy-shed-electricity/) | No overflow | Main and H1 exposed | Two milkings, one cooling cycle record |
| [/learn/poultry-shed-power/](https://energywithmark.com.au/learn/poultry-shed-power/) | No overflow | Main and H1 exposed | Which poultry shed loads must stay available? |
| [/learn/farm-packing-shed-solar/](https://energywithmark.com.au/learn/farm-packing-shed-solar/) | No overflow | Main and H1 exposed | Harvest versus off-season |
| [/learn/rural-off-grid-solar-battery/](https://energywithmark.com.au/learn/rural-off-grid-solar-battery/) | No overflow | Main and H1 exposed | Plan for consecutive low-sun days |
| [/learn/farm-pump-solar-vs-diesel/](https://energywithmark.com.au/learn/farm-pump-solar-vs-diesel/) | No overflow | Main and H1 exposed | Compare the same pumping job |
| [/learn/oval-lighting-electricity/](https://energywithmark.com.au/learn/oval-lighting-electricity/) | No overflow | Main and H1 exposed | Two fictional oval bookings |
| [/learn/community-hall-solar/](https://energywithmark.com.au/learn/community-hall-solar/) | No overflow | Main and H1 exposed | Before the hall committee approves solar |
| [/learn/sports-club-night-time-battery/](https://energywithmark.com.au/learn/sports-club-night-time-battery/) | No overflow | Main and H1 exposed | Can storage cover a fixture? |
| [/learn/solar-for-rented-business/](https://energywithmark.com.au/learn/solar-for-rented-business/) | No overflow | Main and H1 exposed | Who pays, benefits and approves? |
| [/learn/landlord-tenant-rooftop-solar/](https://energywithmark.com.au/learn/landlord-tenant-rooftop-solar/) | No overflow | Main and H1 exposed | Three ways to allocate a solar project |
| [/learn/commercial-roof-solar-readiness/](https://energywithmark.com.au/learn/commercial-roof-solar-readiness/) | No overflow | Main and H1 exposed | Commercial roof decision points |
| [/learn/solar-battery-rebates-vic-nsw/](https://energywithmark.com.au/learn/solar-battery-rebates-vic-nsw/) | No overflow | Main and H1 exposed | Which jurisdiction covers the property? |
| [/learn/solar-installation-and-warranties/](https://energywithmark.com.au/learn/solar-installation-and-warranties/) | No overflow | Main and H1 exposed | Three warranties to keep at hand |
| [/learn/free-energy-assessment-what-to-expect/](https://energywithmark.com.au/learn/free-energy-assessment-what-to-expect/) | No overflow | Main and H1 exposed | Inside a fictional assessment |
| [/learn/rebates-and-incentives/](https://energywithmark.com.au/learn/rebates-and-incentives/) | No overflow | Main and H1 exposed | A rebate is a starting point, not the whole decision |
| [/learn/australian-government-solar-rebates/](https://energywithmark.com.au/learn/australian-government-solar-rebates/) | No overflow | Main and H1 exposed | The useful comparison is cost versus daytime use |
| [/learn/australian-government-battery-rebates/](https://energywithmark.com.au/learn/australian-government-battery-rebates/) | No overflow | Main and H1 exposed | When a battery discount is not enough |
| [/learn/solar-battery-rebates-nsw/](https://energywithmark.com.au/learn/solar-battery-rebates-nsw/) | No overflow | Main and H1 exposed | Choose your NSW pathway |
| [/learn/solar-battery-rebates-victoria/](https://energywithmark.com.au/learn/solar-battery-rebates-victoria/) | No overflow | Main and H1 exposed | Who is arranging the upgrade? |
| [/learn/solar-battery-rebates-queensland/](https://energywithmark.com.au/learn/solar-battery-rebates-queensland/) | No overflow | Main and H1 exposed | Landlord, tenant or housing provider? |
| [/learn/solar-battery-rebates-western-australia/](https://energywithmark.com.au/learn/solar-battery-rebates-western-australia/) | No overflow | Main and H1 exposed | Check the provider and property first |
| [/learn/solar-battery-rebates-south-australia/](https://energywithmark.com.au/learn/solar-battery-rebates-south-australia/) | No overflow | Main and H1 exposed | Buying equipment or improving efficiency? |
| [/learn/solar-battery-rebates-tasmania/](https://energywithmark.com.au/learn/solar-battery-rebates-tasmania/) | No overflow | Main and H1 exposed | Check active and former options |
| [/learn/solar-battery-rebates-act/](https://energywithmark.com.au/learn/solar-battery-rebates-act/) | No overflow | Main and H1 exposed | Compare a rebate with finance |
| [/learn/solar-battery-rebates-northern-territory/](https://energywithmark.com.au/learn/solar-battery-rebates-northern-territory/) | No overflow | Main and H1 exposed | Check the property before the programme |
| [/learn/solar-battery-grants-business/](https://energywithmark.com.au/learn/solar-battery-grants-business/) | No overflow | Main and H1 exposed | What a business owner should check before chasing a grant |
| [/learn/solar-energy-grants-sporting-clubs/](https://energywithmark.com.au/learn/solar-energy-grants-sporting-clubs/) | No overflow | Main and H1 exposed | Three checks that help clubs avoid wasted grant work |
| [/learn/commercial-battery-value/](https://energywithmark.com.au/learn/commercial-battery-value/) | No overflow | Main and H1 exposed | Compare usable energy and power |
| [/learn/manufacturing-shift-work-solar/](https://energywithmark.com.au/learn/manufacturing-shift-work-solar/) | No overflow | Main and H1 exposed | Compare three periods on the same meter chart |

## Government sources used for the new panels

- [NSW residential batteries](https://www.energy.nsw.gov.au/households/upgrades/battery)
- [Solar Homes Victoria](https://www.solar.vic.gov.au/solar-homes-program) and [Victorian Energy Upgrades](https://business.gov.au/grants-and-programs/Victorian-Energy-Upgrades-VIC)
- [Queensland Supercharged Solar for Renters](https://www.qld.gov.au/housing/home-energy-savings/supercharged-solar-for-renters) and [Queensland community housing energy upgrades](https://www.hpw.qld.gov.au/initiatives/queensland-community-housing-energy-upgrades-program)
- [WA Residential Battery Scheme eligibility](https://www.wa.gov.au/organisation/energy-policy-wa/wa-residential-battery-scheme-eligibility-requirements)
- [SA Retailer Energy Productivity Scheme](https://www.sa.gov.au/topics/energy-and-environment/using-saving-energy/retailer-energy-productivity-scheme)
- [Business Tasmania PowerSmart](https://www.business.tas.gov.au/grants-tasmania/grants/powersmart-for-small-business) and [Tasmanian Energy Saver Loan Scheme](https://www.recfit.tas.gov.au/grants_programs/energy-efficiency/energy_saver_loan_scheme)
- [ACT Home Energy Support](https://www.climatechoices.act.gov.au/policy-programs/home-energy-support-rebates-for-homeowners) and [ACT Sustainable Household Scheme](https://www.climatechoices.act.gov.au/policy-programs/sustainable-household-scheme)
- [NT Solar for Multi Dwellings Grant](https://business.gov.au/grants-and-programs/solar-for-multi-dwellings-grant-nt) and [Former NT Home and Business Battery Scheme](https://business.gov.au/grants-and-programs/Home-and-Business-Battery-Scheme-NT)
