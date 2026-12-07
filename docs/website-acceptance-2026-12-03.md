# Energy With Mark production acceptance record

3 December 2026, Melbourne time. This is an evidence record for the [implementation register](website-implementation-register-2026-12-02.csv).

## Production and release evidence

The live health endpoint reported release `pages-821690149e69`, commit `821690149e698d1bfb486813a10f88e6ad7fc7e2`, a reachable database and ready CRM, availability and section 2 schemas. [Live health](https://energywithmark.com.au/api/health)

- Release `ef7aeac` added 55 guide examples and changed the mobile introduction, About, How It Works and Knowledge Hub layouts. The bakery example was confirmed on the production URL.
- Release `8696d2c` added a 360 pixel WebP portrait. The deployed asset decoded as an image and its local encoded size is 30,076 bytes compared with 89,656 bytes for the original. The homepage includes responsive markup.
- Release `b7b8b01` updated the privacy notice to describe consented action measurement and the referring domain. The expanded analytics section was read on the live privacy page. The browser exposed an obsolete footer script targeting a removed element. Commit `9c0a92a` removes it. The obsolete script was absent from the ordinary live URL after deployment.
- Release `8216901` added search title, author attribution, sharing-image and breadcrumb updates. The per-page source checks below use this exact production commit.
- For a regression, use the Cloudflare Pages deployment history to return to an earlier verified production release and reconcile the production branch with a forward revert. Check the public pages and health endpoint again after rollback.

- The next live health check reported release `pages-a9134337f38f` with the database and schemas ready. The assessment page showed both entry points, and assessment intent preselected the assessment option.
- A source link check at `8522401` found 2,166 link instances across the 78 sitemap pages. All checked internal routes and anchors resolved against the page inventory and supported service routes.
- Seven template pages checked at a measured CSS content width of 1,897 px had no horizontal overflow, one H1 and a skip link.

- Live health then confirmed release `pages-852240107898` with the database and schemas ready. Chrome opened the new Quick Check example using the keyboard and showed the illustrative $1,800 annual bill. The optional property category was collapsed behind its own control.

## Legacy routes and crawl

The ordinary live sitemap contained 78 URLs. Every sitemap page was visited in Chrome during the routing pass, with a unique title, one H1, a description and a matching canonical. The manufacturing and commercial battery pages are in the ordinary sitemap. The permanent redirect rules restore the backup, commercial battery, preparation and guide index URLs. The example-assessment and historical tariff article routes reach relevant examples. Unknown page and asset paths displayed the branded missing-page response after the fallback repair. CRM Today, progress, bill upload, health, both calculators and the enquiry route remained reachable during the retest.

## Official programme information

The live Game On guide states that Round 1 closed on 13 July 2026 and that Round 2 is expected in the first half of 2027. The department's 1 December update confirms those dates. [DCCEEW](https://www.dcceew.gov.au/energy/programs/sports-clubs-energy-climate-upgrades)

## Calculators, PDFs and enquiries

A live Quick Check case annualised a quarterly bill of $450 to $1,800. The detailed calculator carried through the data, used a 91-day billing period, displayed results and downloaded a 1,127,731-byte PDF. The PDF was independently identified as three A4 pages. Required enquiry fields had labels. An empty keyboard submission focused the first invalid field without displaying success. Phone was required with a call preference and optional with email. Required service consent and unchecked optional marketing consent remained separate. Positive enquiry, attachment and CRM record evidence still requires a tagged production test that cannot be taken as a genuine sales enquiry. Appendix and booking evidence remain open.

## Lighthouse lab results

These are synthetic PageSpeed runs. The tested reports showed no field data. CLS was zero in every reported lab run. Lab blocking time is available below. Field INP and Core Web Vitals status remain unverified.

| Route | Mobile score | Mobile LCP | Desktop score | Desktop LCP | Mobile / desktop TBT |
|---|---:|---:|---:|---:|---:|
| Home | 97 | 2.104 s | 100 | 0.526 s | 0 / 0 ms |
| Quick Check | 100 | 0.901 s | 100 | 0.244 s | 0 / 0 ms |
| Free assessment | 99 | 0.901 s | 100 | 0.481 s | 0 / 0 ms |
| Detailed calculator | 98 | 0.901 s | 100 | 0.241 s | 23 / 6 ms |
| About | 99 | 0.901 s | 100 | 0.503 s | 0 / 0 ms |
| Knowledge Hub | 99 | 0.902 s | 100 | 0.432 s | 0 / 0 ms |
| Bakery guide | 99 | 0.901 s | 100 | 0.418 s | 0 / 0 ms |
| Federal battery guide | 99 | 0.901 s | 100 | 0.243 s | 0 / 0 ms |

The seven non-homepage routes scored 100 in the automated accessibility audit on both form factors. The homepage scored 100 on desktop. Keyboard, screen-reader and device-specific manual acceptance are separate open checks. The browser viewport override did not change the measured desktop width, so that run does not count towards the requested phone-width matrix.

## Search and analytics

The 27 November Google indexing update showed 34 indexed and 87 excluded URLs. The baseline Google sitemap read had 76 discovered URLs. The Bing baseline showed 11 moderate recommendations affecting 10 pages. GA4 consented customer-action instrumentation was published in `7600df5`, `62c281d` and `bd03d44`. Google Search Console showed the updated sitemap submitted and read on 2 December, with Success and 78 discovered pages. Bing accepted the changed sitemap on 2 December and displayed Processing with the previous 76 discovered URLs. GA4 Realtime recorded both `quick_check_start` and `quick_check_result` from a consented synthetic check. GA4 Admin showed `generate_lead` already designated a key event, with no stream data detected. CRM-backed lead receipt in GA4 still requires a controlled end-to-end test.

## Page inventory at the production commit

All rows have one H1 and a self-referencing canonical, and every included JSON-LD script parsed as JSON. This is a source check at the deployed revision.

| URL | Title | JSON-LD types |
|---|---|---|
| / | Solar, Battery & Energy Advice for Australia \| Energy With Mark | Organization, WebSite |
| /energy-check/ | Free 60-Second Energy Check Australia \| Energy With Mark | Organization |
| /free-assessment/ | Free Energy Assessment &amp; Ask Mark \| Energy With Mark | Organization |
| /how-it-works/ | How It Works \| Free Energy Advice with Mark | Organization |
| /calculator/ | Detailed Energy Calculator \| Energy With Mark | None |
| /privacy/ | Privacy \| Energy With Mark | None |
| /about/ | About Mark Fitzpatrick \| Energy With Mark Australia | Organization, Person |
| /learn/ | Solar, Battery &amp; Electricity Bill Questions \| Energy With Mark | None |
| /learn/business-energy/ | Solar and Energy Bills for Australian Businesses \| Energy With Mark | WebPage |
| /learn/bakery-energy/ | Solar for Bakeries: Ovens, Cool Rooms &amp; Power Bills \| Energy With Mark | WebPage, BreadcrumbList |
| /learn/mechanical-workshop-energy/ | Solar & Power Bills for Mechanical Workshops \| Energy With Mark | Article, BreadcrumbList |
| /learn/cold-storage-refrigeration-energy/ | Cold Room &amp; Refrigeration Energy Costs | Article |
| /learn/understand-your-bill/ | How to Read Your Electricity Bill in Australia \| Energy With Mark | Article, BreadcrumbList |
| /learn/farm-irrigation-pump-energy/ | Farm Irrigation Pump Energy: Solar, Costs &amp; Timing \| Energy With Mark | Article, BreadcrumbList |
| /learn/sporting-club-energy/ | Sporting Club Energy Costs, Solar &amp; Batteries \| Energy With Mark | Article, BreadcrumbList |
| /learn/cafe-restaurant-energy/ | Cafe &amp; Restaurant Electricity Costs: Energy Guide \| Energy With Mark | Article, BreadcrumbList |
| /learn/should-i-buy-home-battery/ | Should I Buy a Home Solar Battery? | Article, BreadcrumbList |
| /learn/solar-quotes-compare/ | How to Compare Solar Quotes in Australia: Checklist \| Energy With Mark | Article, BreadcrumbList |
| /learn/is-solar-worth-it-home/ | Is Solar Worth It for an Australian Home? \| Energy With Mark | Article, BreadcrumbList |
| /learn/what-size-solar-system/ | What Size Solar System Does Your Home Need? \| Energy With Mark | Article, BreadcrumbList |
| /learn/battery-backup-blackouts/ | Do Solar Batteries Work During Blackouts? \| Energy With Mark | Article, BreadcrumbList |
| /learn/high-electricity-bill-with-solar/ | Why Is My Power Bill So High With Solar? \| Energy With Mark | Article, BreadcrumbList |
| /learn/business-demand-charges/ | Business Demand Charges Explained \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-panel-direction-shading/ | Solar Panel Direction, Roof Angle and Shade \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-with-electric-vehicle/ | Solar Panels and Electric Vehicle Charging \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-for-home-office/ | Solar for Households Working from Home \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-system-low-output/ | Why Is My Solar System Producing Less Electricity? \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-for-older-roofs/ | Installing Solar on an Older Roof: What to Check \| Energy With Mark | Article, BreadcrumbList |
| /learn/battery-size-for-home/ | What Size Battery Does a Home Need? \| Energy With Mark | Article, BreadcrumbList |
| /learn/battery-for-existing-solar/ | Adding a Battery to Existing Solar \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-payback/ | Home Battery Payback: What to Check \| Energy With Mark | Article, BreadcrumbList |
| /learn/virtual-power-plants/ | Virtual Power Plants: What Battery Owners Should Check | Article, BreadcrumbList |
| /learn/battery-safety-installation/ | Home Battery Installation and Safety \| Energy With Mark | Article, BreadcrumbList |
| /learn/home-battery-vs-load-shifting/ | Home Battery or Daytime Power Use? What to Check \| Energy With Mark | Article, BreadcrumbList |
| /learn/smart-meter-data/ | How to Read Smart Meter Electricity Data \| Energy With Mark | Article, BreadcrumbList |
| /learn/flat-rate-vs-time-of-use/ | Flat Rate vs Time-of-Use Electricity Plans \| Energy With Mark | Article, BreadcrumbList |
| /learn/controlled-load-hot-water/ | Controlled Load Electricity and Hot Water \| Energy With Mark | Article, BreadcrumbList |
| /learn/compare-electricity-plans-vic-nsw/ | Compare Electricity Plans in Victoria and NSW \| Energy With Mark | Article, BreadcrumbList |
| /learn/business-energy-audit-first-steps/ | How to start a business energy audit \| Energy With Mark | Article, BreadcrumbList |
| /learn/pub-hotel-energy/ | Energy Costs for Pubs and Hotels | Article, BreadcrumbList |
| /learn/retail-shop-air-conditioning-energy/ | Air conditioning and solar for retail shops \| Energy With Mark | Article, BreadcrumbList |
| /learn/supermarket-display-fridges-energy/ | Display fridges and supermarket electricity use \| Energy With Mark | Article, BreadcrumbList |
| /learn/laundromat-energy/ | Energy costs for laundromats and commercial laundry \| Energy With Mark | Article, BreadcrumbList |
| /learn/welding-fabrication-energy/ | Energy use in welding and fabrication workshops \| Energy With Mark | Article, BreadcrumbList |
| /learn/childcare-energy/ | Energy Costs for Childcare Centres | Article, BreadcrumbList |
| /learn/church-energy/ | Energy costs for churches and places of worship \| Energy With Mark | Article, BreadcrumbList |
| /learn/school-energy/ | How schools can review energy costs \| Energy With Mark | Article, BreadcrumbList |
| /learn/community-facility-energy/ | Energy costs for community facilities \| Energy With Mark | Article, BreadcrumbList |
| /learn/hairdresser-salon-electricity/ | Electricity Costs for Hairdressers and Salons | Article, BreadcrumbList |
| /learn/dairy-shed-electricity/ | Dairy shed electricity: where to start \| Energy With Mark | Article, BreadcrumbList |
| /learn/poultry-shed-power/ | Poultry shed power: ventilation, heating and backup \| Energy With Mark | Article, BreadcrumbList |
| /learn/farm-packing-shed-solar/ | Solar and energy use in a farm packing shed \| Energy With Mark | Article, BreadcrumbList |
| /learn/rural-off-grid-solar-battery/ | Rural Off-Grid Solar and Battery Planning | Article, BreadcrumbList |
| /learn/farm-pump-solar-vs-diesel/ | Solar vs diesel for farm pumping: costs and choices \| Energy With Mark | Article, BreadcrumbList |
| /learn/oval-lighting-electricity/ | Sports ground and oval lighting costs: a club guide \| Energy With Mark | Article, BreadcrumbList |
| /learn/community-hall-solar/ | Solar for community halls: what to check first \| Energy With Mark | Article, BreadcrumbList |
| /learn/sports-club-night-time-battery/ | Batteries for Sporting Clubs Used at Night | Article, BreadcrumbList |
| /learn/solar-for-rented-business/ | Can a business install solar on rented premises? \| Energy With Mark | Article, BreadcrumbList |
| /learn/landlord-tenant-rooftop-solar/ | Landlord and tenant solar arrangements \| Energy With Mark | Article, BreadcrumbList |
| /learn/commercial-roof-solar-readiness/ | Is a commercial roof ready for solar? \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-vic-nsw/ | Solar and battery incentives in Victoria and NSW \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-installation-and-warranties/ | Solar installation, warranties and aftercare \| Energy With Mark | Article, BreadcrumbList |
| /learn/free-energy-assessment-what-to-expect/ | What happens during a free energy assessment? \| Energy With Mark | Article, BreadcrumbList |
| /learn/rebates-and-incentives/ | Solar, Battery &amp; Energy Rebates in Australia \| Energy With Mark | WebPage, BreadcrumbList |
| /learn/australian-government-solar-rebates/ | Australian Solar Rebates and STC Discounts | Article, BreadcrumbList |
| /learn/australian-government-battery-rebates/ | Cheaper Home Batteries Program Explained | Article, BreadcrumbList |
| /learn/solar-battery-rebates-nsw/ | Solar, Battery &amp; Energy Rebates in NSW \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-victoria/ | Solar, Battery &amp; Energy Rebates in Victoria \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-queensland/ | Solar, Battery &amp; Energy Rebates in Queensland \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-western-australia/ | WA Solar, Battery &amp; Energy Rebates | Article, BreadcrumbList |
| /learn/solar-battery-rebates-south-australia/ | Solar, Battery &amp; Energy Rebates in South Australia \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-tasmania/ | Solar, Battery &amp; Energy Rebates in Tasmania \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-act/ | Solar, Battery &amp; Energy Rebates in the ACT \| Energy With Mark | Article, BreadcrumbList |
| /learn/solar-battery-rebates-northern-territory/ | NT Solar, Battery &amp; Energy Rebates | Article, BreadcrumbList |
| /learn/solar-battery-grants-business/ | Solar and Battery Grants for Australian Businesses | Article, BreadcrumbList |
| /learn/solar-energy-grants-sporting-clubs/ | Energy Grants for Australian Sporting Clubs | Article, BreadcrumbList |
| /learn/commercial-battery-value/ | Would a battery pay its way at my business? \| Energy With Mark | Article, BreadcrumbList |
| /learn/manufacturing-shift-work-solar/ | Does solar suit a factory running shifts? \| Energy With Mark | Article, BreadcrumbList |

## Open acceptance

The full audit is still in progress. Close the original page-specific rows against their own evidence, including the requested viewport matrix, visual and keyboard review, remaining official scheme reviews, authenticated CRM and GA4 lead receipt, Bing recrawl and the remaining search dashboard checks. Search-engine processing and ranking outcomes require separate observation.
