import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const pages = [
  { file: "learn/commercial-battery-value/index.html", canonical: "https://energywithmark.com.au/learn/commercial-battery-value/" },
  { file: "learn/manufacturing-shift-work-solar/index.html", canonical: "https://energywithmark.com.au/learn/manufacturing-shift-work-solar/" },
  { file: "index.html", canonical: "https://energywithmark.com.au/" },
  { file: "energy-check/index.html", canonical: "https://energywithmark.com.au/energy-check/" },
  { file: "free-assessment/index.html", canonical: "https://energywithmark.com.au/free-assessment/" },
  { file: "how-it-works/index.html", canonical: "https://energywithmark.com.au/how-it-works/" },
  { file: "calculator/index.html", canonical: "https://energywithmark.com.au/calculator/" },
  { file: "privacy/index.html", canonical: "https://energywithmark.com.au/privacy/" },
  { file: "about/index.html", canonical: "https://energywithmark.com.au/about/" },
  { file: "learn/index.html", canonical: "https://energywithmark.com.au/learn/" },
  { file: "learn/business-energy/index.html", canonical: "https://energywithmark.com.au/learn/business-energy/" },
  { file: "learn/bakery-energy/index.html", canonical: "https://energywithmark.com.au/learn/bakery-energy/" },
  { file: "learn/mechanical-workshop-energy/index.html", canonical: "https://energywithmark.com.au/learn/mechanical-workshop-energy/" },
  { file: "learn/cold-storage-refrigeration-energy/index.html", canonical: "https://energywithmark.com.au/learn/cold-storage-refrigeration-energy/" },
  { file: "learn/understand-your-bill/index.html", canonical: "https://energywithmark.com.au/learn/understand-your-bill/" },
  { file: "learn/farm-irrigation-pump-energy/index.html", canonical: "https://energywithmark.com.au/learn/farm-irrigation-pump-energy/" },
  { file: "learn/sporting-club-energy/index.html", canonical: "https://energywithmark.com.au/learn/sporting-club-energy/" },
  { file: "learn/cafe-restaurant-energy/index.html", canonical: "https://energywithmark.com.au/learn/cafe-restaurant-energy/" },
  { file: "learn/should-i-buy-home-battery/index.html", canonical: "https://energywithmark.com.au/learn/should-i-buy-home-battery/" },
  { file: "learn/solar-quotes-compare/index.html", canonical: "https://energywithmark.com.au/learn/solar-quotes-compare/" },
  { file: "learn/is-solar-worth-it-home/index.html", canonical: "https://energywithmark.com.au/learn/is-solar-worth-it-home/" },
  { file: "learn/what-size-solar-system/index.html", canonical: "https://energywithmark.com.au/learn/what-size-solar-system/" },
  { file: "learn/battery-backup-blackouts/index.html", canonical: "https://energywithmark.com.au/learn/battery-backup-blackouts/" },
  { file: "learn/high-electricity-bill-with-solar/index.html", canonical: "https://energywithmark.com.au/learn/high-electricity-bill-with-solar/" },
  { file: "learn/business-demand-charges/index.html", canonical: "https://energywithmark.com.au/learn/business-demand-charges/" },
  { file: "learn/solar-panel-direction-shading/index.html", canonical: "https://energywithmark.com.au/learn/solar-panel-direction-shading/" },
  { file: "learn/solar-with-electric-vehicle/index.html", canonical: "https://energywithmark.com.au/learn/solar-with-electric-vehicle/" },
  { file: "learn/solar-for-home-office/index.html", canonical: "https://energywithmark.com.au/learn/solar-for-home-office/" },
  { file: "learn/solar-system-low-output/index.html", canonical: "https://energywithmark.com.au/learn/solar-system-low-output/" },
  { file: "learn/solar-for-older-roofs/index.html", canonical: "https://energywithmark.com.au/learn/solar-for-older-roofs/" },
  { file: "learn/battery-size-for-home/index.html", canonical: "https://energywithmark.com.au/learn/battery-size-for-home/" },
  { file: "learn/battery-for-existing-solar/index.html", canonical: "https://energywithmark.com.au/learn/battery-for-existing-solar/" },
  { file: "learn/solar-battery-payback/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-payback/" },
  { file: "learn/virtual-power-plants/index.html", canonical: "https://energywithmark.com.au/learn/virtual-power-plants/" },
  { file: "learn/battery-safety-installation/index.html", canonical: "https://energywithmark.com.au/learn/battery-safety-installation/" },
  { file: "learn/home-battery-vs-load-shifting/index.html", canonical: "https://energywithmark.com.au/learn/home-battery-vs-load-shifting/" },
  { file: "learn/smart-meter-data/index.html", canonical: "https://energywithmark.com.au/learn/smart-meter-data/" },
  { file: "learn/flat-rate-vs-time-of-use/index.html", canonical: "https://energywithmark.com.au/learn/flat-rate-vs-time-of-use/" },
  { file: "learn/controlled-load-hot-water/index.html", canonical: "https://energywithmark.com.au/learn/controlled-load-hot-water/" },
  { file: "learn/compare-electricity-plans-vic-nsw/index.html", canonical: "https://energywithmark.com.au/learn/compare-electricity-plans-vic-nsw/" },
  { file: "learn/business-energy-audit-first-steps/index.html", canonical: "https://energywithmark.com.au/learn/business-energy-audit-first-steps/" },
  { file: "learn/pub-hotel-energy/index.html", canonical: "https://energywithmark.com.au/learn/pub-hotel-energy/" },
  { file: "learn/retail-shop-air-conditioning-energy/index.html", canonical: "https://energywithmark.com.au/learn/retail-shop-air-conditioning-energy/" },
  { file: "learn/supermarket-display-fridges-energy/index.html", canonical: "https://energywithmark.com.au/learn/supermarket-display-fridges-energy/" },
  { file: "learn/laundromat-energy/index.html", canonical: "https://energywithmark.com.au/learn/laundromat-energy/" },
  { file: "learn/welding-fabrication-energy/index.html", canonical: "https://energywithmark.com.au/learn/welding-fabrication-energy/" },
  { file: "learn/childcare-energy/index.html", canonical: "https://energywithmark.com.au/learn/childcare-energy/" },
  { file: "learn/church-energy/index.html", canonical: "https://energywithmark.com.au/learn/church-energy/" },
  { file: "learn/school-energy/index.html", canonical: "https://energywithmark.com.au/learn/school-energy/" },
  { file: "learn/community-facility-energy/index.html", canonical: "https://energywithmark.com.au/learn/community-facility-energy/" },
  { file: "learn/hairdresser-salon-electricity/index.html", canonical: "https://energywithmark.com.au/learn/hairdresser-salon-electricity/" },
  { file: "learn/dairy-shed-electricity/index.html", canonical: "https://energywithmark.com.au/learn/dairy-shed-electricity/" },
  { file: "learn/poultry-shed-power/index.html", canonical: "https://energywithmark.com.au/learn/poultry-shed-power/" },
  { file: "learn/farm-packing-shed-solar/index.html", canonical: "https://energywithmark.com.au/learn/farm-packing-shed-solar/" },
  { file: "learn/rural-off-grid-solar-battery/index.html", canonical: "https://energywithmark.com.au/learn/rural-off-grid-solar-battery/" },
  { file: "learn/farm-pump-solar-vs-diesel/index.html", canonical: "https://energywithmark.com.au/learn/farm-pump-solar-vs-diesel/" },
  { file: "learn/oval-lighting-electricity/index.html", canonical: "https://energywithmark.com.au/learn/oval-lighting-electricity/" },
  { file: "learn/community-hall-solar/index.html", canonical: "https://energywithmark.com.au/learn/community-hall-solar/" },
  { file: "learn/sports-club-night-time-battery/index.html", canonical: "https://energywithmark.com.au/learn/sports-club-night-time-battery/" },
  { file: "learn/solar-for-rented-business/index.html", canonical: "https://energywithmark.com.au/learn/solar-for-rented-business/" },
  { file: "learn/landlord-tenant-rooftop-solar/index.html", canonical: "https://energywithmark.com.au/learn/landlord-tenant-rooftop-solar/" },
  { file: "learn/commercial-roof-solar-readiness/index.html", canonical: "https://energywithmark.com.au/learn/commercial-roof-solar-readiness/" },
  { file: "learn/solar-battery-rebates-vic-nsw/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-vic-nsw/" },
  { file: "learn/solar-installation-and-warranties/index.html", canonical: "https://energywithmark.com.au/learn/solar-installation-and-warranties/" },
  { file: "learn/free-energy-assessment-what-to-expect/index.html", canonical: "https://energywithmark.com.au/learn/free-energy-assessment-what-to-expect/" },
  { file: "learn/rebates-and-incentives/index.html", canonical: "https://energywithmark.com.au/learn/rebates-and-incentives/" },
  { file: "learn/australian-government-solar-rebates/index.html", canonical: "https://energywithmark.com.au/learn/australian-government-solar-rebates/" },
  { file: "learn/australian-government-battery-rebates/index.html", canonical: "https://energywithmark.com.au/learn/australian-government-battery-rebates/" },
  { file: "learn/solar-battery-rebates-nsw/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-nsw/" },
  { file: "learn/solar-battery-rebates-victoria/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-victoria/" },
  { file: "learn/solar-battery-rebates-queensland/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-queensland/" },
  { file: "learn/solar-battery-rebates-western-australia/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-western-australia/" },
  { file: "learn/solar-battery-rebates-south-australia/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-south-australia/" },
  { file: "learn/solar-battery-rebates-tasmania/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-tasmania/" },
  { file: "learn/solar-battery-rebates-act/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-act/" },
  { file: "learn/solar-battery-rebates-northern-territory/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-rebates-northern-territory/" },
  { file: "learn/solar-battery-grants-business/index.html", canonical: "https://energywithmark.com.au/learn/solar-battery-grants-business/" },
  { file: "learn/solar-energy-grants-sporting-clubs/index.html", canonical: "https://energywithmark.com.au/learn/solar-energy-grants-sporting-clubs/" },
];

test("public pages declare one canonical URL and social preview metadata", async () => {
  for (const page of pages) {
    const html = await readFile(new URL(page.file, root), "utf8");
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1, page.file);
    assert.ok(html.includes('<link rel="canonical" href="' + page.canonical + '">'), page.file);
    assert.ok(html.includes('<meta property="og:url" content="' + page.canonical + '">'), page.file);
    assert.match(html, /<meta property="og:title" content="[^"]+">/);
    assert.match(html, /<meta property="og:description" content="[^"]+">/);
    assert.doesNotMatch(html, /\$\{[^}]+\}/, "metadata must not contain an unexpanded template");
  }
});

test("sitemap lists only the canonical public pages", async () => {
  const xml = await readFile(new URL("sitemap.xml", root), "utf8");
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual([...urls].sort(), pages.map((page) => page.canonical).sort());
  assert.doesNotMatch(xml, /\/crm\/|\/progress\/|\/api\//);
});

test("robots advertises sitemap and discourages indexing private or personalized routes", async () => {
  const robots = await readFile(new URL("robots.txt", root), "utf8");
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  for (const route of ["/api/", "/crm/", "/progress/"]) assert.ok(robots.includes("Disallow: " + route));
  const progress = await readFile(new URL("progress/index.html", root), "utf8");
  assert.match(progress, /name="robots" content="noindex, nofollow"/);
});

test("quick estimate tells visitors which property cases receive a preliminary range", async () => {
  const home = await readFile(new URL("energy-check/index.html", root), "utf8");
  assert.match(home, /Some homes can see a first guide to savings, system size and cost/);
  assert.match(home, /For other sites, I.ll explain what we need to check next/);
  assert.match(home, /not a quote or system design/);
  assert.match(home, /No contact details needed/);
});

test("customer-facing pages retain only the Energy With Mark contact identity and working funnel destinations", async () => {
  const approved = "mark@energywithmark.com.au";
  const privatePages = ["bill-upload/index.html", "progress/index.html"];
  const customerPages = [...pages.map(page => page.file), ...privatePages];
  for (const file of customerPages) {
    const html = await readFile(new URL(file, root), "utf8");
    const emails = [...html.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)].map(match => match[0].toLowerCase());
    assert.ok(emails.length > 0, file + " must expose the approved business identity");
    assert.ok(emails.every(email => email === approved), file + " must never show a partner/internal identity");
    const mailtos = [...html.matchAll(/href="mailto:([^"?#]+)/gi)].map(match => match[1].toLowerCase());
    assert.ok(mailtos.every(address => address === approved), file + " has a customer-facing mailto to another identity");
    if (privatePages.includes(file)) {
      assert.match(html, /<meta name="robots" content="noindex, nofollow">/, file);
      assert.doesNotMatch(html, /public-analytics\.js/, file + " must not load public analytics");
    }
  }
  const home = await readFile(new URL("index.html", root), "utf8");
  const check = await readFile(new URL("energy-check/index.html", root), "utf8");
  const assessment = await readFile(new URL("free-assessment/index.html", root), "utf8");
  assert.match(home, /href="\/energy-check\//, "homepage must offer the free check");
  assert.match(home, /href="\/free-assessment\//, "homepage must offer an assessment");
  assert.match(check, /href="\/free-assessment\//, "quick check must lead to the consent-based assessment");
  assert.match(assessment, /id="enquiry-form"/, "assessment must retain the original consent-based enquiry form");
  for (const file of pages.filter(page => page.file.startsWith("learn/")).map(page => page.file)) {
    const html = await readFile(new URL(file, root), "utf8");
    assert.match(html, /href="\/free-assessment\//, file + " must offer the real assessment funnel");
  }
  const intake = await readFile(new URL("functions/api/enquiries.ts", root), "utf8");
  assert.match(intake, /mark@energywithmark\.com\.au/, "customer-facing enquiry failure must use EWM mailbox");
  assert.doesNotMatch(intake, /mark\.fitzpatrick@classaenergy\.com\.au/i);
});
