import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const sitemap=readFileSync(new URL("../../sitemap.xml",import.meta.url),"utf8");
const analytics=readFileSync(new URL("../../public-analytics.js",import.meta.url),"utf8");
const routes=sitemap.split("<loc>").slice(1).map(x=>new URL(x.split("</loc>")[0]).pathname);
const source=analytics.split("const allowedPaths = new Set([")[1]?.split("]);")[0]||"";
const allowed=new Set(source.split('"').filter((_,i)=>i%2===1));

test("every canonical public sitemap page can opt in to GA4, including new guides",()=>{
 assert.equal(routes.length,78,"Review public routes whenever the sitemap changes");
 assert.equal(new Set(routes).size,routes.length,"Duplicate sitemap URLs");
 for(const route of ["/learn/mechanical-workshop-energy/","/learn/farm-irrigation-pump-energy/","/learn/sporting-club-energy/","/learn/cafe-restaurant-energy/","/learn/should-i-buy-home-battery/","/learn/solar-quotes-compare/","/learn/is-solar-worth-it-home/","/learn/what-size-solar-system/","/learn/battery-backup-blackouts/","/learn/high-electricity-bill-with-solar/","/learn/business-demand-charges/","/learn/solar-panel-direction-shading/","/learn/solar-with-electric-vehicle/","/learn/solar-for-home-office/","/learn/solar-system-low-output/","/learn/solar-for-older-roofs/","/learn/battery-size-for-home/","/learn/battery-for-existing-solar/","/learn/solar-battery-payback/","/learn/virtual-power-plants/","/learn/home-battery-vs-load-shifting/","/learn/smart-meter-data/","/learn/flat-rate-vs-time-of-use/","/learn/controlled-load-hot-water/","/learn/compare-electricity-plans-vic-nsw/","/learn/business-energy-audit-first-steps/","/learn/pub-hotel-energy/","/learn/retail-shop-air-conditioning-energy/","/learn/supermarket-display-fridges-energy/","/learn/laundromat-energy/","/learn/welding-fabrication-energy/","/learn/childcare-energy/","/learn/church-energy/","/learn/school-energy/","/learn/community-facility-energy/","/learn/hairdresser-salon-electricity/","/learn/dairy-shed-electricity/","/learn/poultry-shed-power/","/learn/farm-packing-shed-solar/","/learn/rural-off-grid-solar-battery/","/learn/battery-safety-installation/","/learn/farm-pump-solar-vs-diesel/","/learn/oval-lighting-electricity/","/learn/community-hall-solar/","/learn/sports-club-night-time-battery/","/learn/solar-for-rented-business/","/learn/landlord-tenant-rooftop-solar/","/learn/commercial-roof-solar-readiness/","/learn/solar-battery-rebates-vic-nsw/","/learn/solar-installation-and-warranties/","/learn/free-energy-assessment-what-to-expect/"])assert.ok(allowed.has(route),route+" excluded from GA4");
 for(const route of ["/learn/commercial-battery-value/","/learn/manufacturing-shift-work-solar/"])assert.ok(routes.includes(route)&&allowed.has(route),route+" missing from reviewed public inventory");
 for(const route of routes)assert.ok(allowed.has(route),route+" excluded from GA4 after consent");
 for(const route of allowed)assert.ok(routes.includes(route),route+" is not an approved public route");
});
test("public analytics still requires opt-in and excludes private pages and personal details",()=>{
 for(const route of ["/crm/","/api/","/progress/"])assert.ok(!allowed.has(route));
 assert.ok(analytics.includes('currentChoice === "yes"'));
 assert.ok(analytics.includes("navigator.globalPrivacyControl === true"));
 assert.ok(analytics.includes('let safeReferrer = "";'));
 assert.ok(analytics.includes('safeReferrer = referrer.origin + "/"'));
 assert.ok(analytics.includes('page_referrer: safeReferrer'));
 assert.ok(analytics.includes("send_page_view: false"));
 for(const forbidden of ["customer_email","bill_contents","enquiry_id"])assert.ok(!analytics.includes(forbidden));
});
