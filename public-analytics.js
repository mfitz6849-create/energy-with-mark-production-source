/* Energy With Mark: optional GA4, public pages only. Never transmit customer data. */
(() => {
  "use strict";
  const measurementId = "G-22EYYXBP2S";
  const allowedPaths = new Set(["/","/energy-check/","/free-assessment/","/how-it-works/","/calculator/","/privacy/","/about/","/learn/","/learn/business-energy/","/learn/bakery-energy/","/learn/mechanical-workshop-energy/","/learn/cold-storage-refrigeration-energy/","/learn/understand-your-bill/","/learn/farm-irrigation-pump-energy/","/learn/sporting-club-energy/","/learn/cafe-restaurant-energy/","/learn/should-i-buy-home-battery/","/learn/solar-quotes-compare/","/learn/is-solar-worth-it-home/","/learn/what-size-solar-system/","/learn/battery-backup-blackouts/","/learn/high-electricity-bill-with-solar/","/learn/business-demand-charges/","/learn/solar-panel-direction-shading/","/learn/solar-with-electric-vehicle/","/learn/solar-for-home-office/","/learn/solar-system-low-output/","/learn/solar-for-older-roofs/","/learn/battery-size-for-home/","/learn/battery-for-existing-solar/","/learn/solar-battery-payback/","/learn/virtual-power-plants/","/learn/battery-safety-installation/","/learn/home-battery-vs-load-shifting/","/learn/smart-meter-data/","/learn/flat-rate-vs-time-of-use/","/learn/controlled-load-hot-water/","/learn/compare-electricity-plans-vic-nsw/","/learn/business-energy-audit-first-steps/","/learn/pub-hotel-energy/","/learn/retail-shop-air-conditioning-energy/","/learn/supermarket-display-fridges-energy/","/learn/laundromat-energy/","/learn/welding-fabrication-energy/","/learn/childcare-energy/","/learn/church-energy/","/learn/school-energy/","/learn/community-facility-energy/","/learn/hairdresser-salon-electricity/","/learn/dairy-shed-electricity/","/learn/poultry-shed-power/","/learn/farm-packing-shed-solar/","/learn/rural-off-grid-solar-battery/","/learn/farm-pump-solar-vs-diesel/","/learn/oval-lighting-electricity/","/learn/community-hall-solar/","/learn/sports-club-night-time-battery/","/learn/solar-for-rented-business/","/learn/landlord-tenant-rooftop-solar/","/learn/commercial-roof-solar-readiness/","/learn/solar-battery-rebates-vic-nsw/","/learn/rebates-and-incentives/","/learn/australian-government-solar-rebates/","/learn/australian-government-battery-rebates/","/learn/solar-battery-rebates-nsw/","/learn/solar-battery-rebates-victoria/","/learn/solar-battery-rebates-queensland/","/learn/solar-battery-rebates-western-australia/","/learn/solar-battery-rebates-south-australia/","/learn/solar-battery-rebates-tasmania/","/learn/solar-battery-rebates-act/","/learn/solar-battery-rebates-northern-territory/","/learn/solar-battery-grants-business/","/learn/solar-energy-grants-sporting-clubs/","/learn/solar-installation-and-warranties/","/learn/free-energy-assessment-what-to-expect/","/learn/commercial-battery-value/","/learn/manufacturing-shift-work-solar/"]);
  // Pages deployment and preview URLs must not share the live GA4 stream.
  if (location.origin !== "https://energywithmark.com.au" || !allowedPaths.has(location.pathname)) return;
  const choiceKey = "ewm-public-analytics-choice-v1";
  let started = false;
  let currentChoice = null;
  try { currentChoice = localStorage.getItem(choiceKey); } catch {}
  const privacySignal = navigator.globalPrivacyControl === true;
  // Keep only broad, non-personal campaign labels; never expose enquiry IDs,
  // references, user-entered values, or arbitrary query strings to GA4.
  const safeCampaign = new URLSearchParams();
  for (const name of ["utm_source", "utm_medium", "utm_campaign"]) {
    const value = new URLSearchParams(location.search).get(name);
    if (value && /^[a-z0-9][a-z0-9_-]{0,59}$/i.test(value)) safeCampaign.set(name, value);
  }
  const safeLocation = location.origin + location.pathname +
    (safeCampaign.toString() ? "?" + safeCampaign.toString() : "");
  // A referring site is useful attribution. Never send its path or query.
  let safeReferrer = "";
  try {
    const referrer = new URL(document.referrer);
    if (referrer.protocol === "https:" && referrer.origin !== location.origin)
      safeReferrer = referrer.origin + "/";
  } catch {}
  const settings = {
    page_location: safeLocation,
    page_referrer: safeReferrer,
    page_title: document.title,
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  };
  function enableAnalytics() {
    if (started || privacySignal) return;
    // Do not install a duplicate if another managed Google tag already exists.
    if (document.querySelector('script[src*="googletagmanager.com/gtag/js"],script[src*="googletagmanager.com/gtm.js"]')) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("set", settings);
    window.gtag("config", measurementId, { ...settings, send_page_view: false });
    const tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
    document.head.appendChild(tag);
    window.gtag("event", "page_view", settings);
  }
  // Only constant event names and categories leave the page.
  const actions = new Set(["quick_check_start", "quick_check_result", "quick_check_next_action",
    "calculator_start", "calculator_result", "pdf_generated", "bill_upload_complete",
    "telephone_selected", "email_selected"]);
  const recorded = new Set();
  function emit(name, extra = {}) {
    if (currentChoice !== "yes" || !started || privacySignal || typeof window.gtag !== "function") return false;
    window.gtag("event", name, { ...extra, page_location: safeLocation, page_referrer: safeReferrer });
    return true;
  }
  function trackAction(name) {
    if (!actions.has(name)) return;
    if (name.endsWith("_start") && recorded.has(name)) return;
    if (emit(name) && name.endsWith("_start")) recorded.add(name);
  }
  window.EWMAnalytics = Object.freeze({
    trackAction,
    trackEnquiryCreated(kind, reference) {
      if (reference && recorded.has(reference)) return;
      const category = ["assessment", "question", "callback"].includes(kind) ? kind : "other";
      if (emit("generate_lead", { method: "website_form", enquiry_type: category }) && reference) recorded.add(reference);
    }
  });
  document.addEventListener("input", event => {
    const form = event.target.closest?.("form");
    if (form?.id === "quick-calculator") trackAction("quick_check_start");
    if (form?.id === "detailed-calculator") trackAction("calculator_start");
  });
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    if (link.protocol === "tel:") trackAction("telephone_selected");
    if (link.protocol === "mailto:") trackAction("email_selected");
  });
  const style = document.createElement("style");
  style.textContent = `
    .ewm-analytics-banner{position:fixed;z-index:2000;bottom:14px;left:14px;right:14px;margin:0 auto;max-width:660px;background:#10263e;color:#fff;border:1px solid #acc5d4;box-shadow:0 8px 26px #0817277a;border-radius:14px;padding:15px 18px;font:inherit}
    .ewm-analytics-banner p{font-size:15px;line-height:1.5;margin:0 0 12px;color:#fff}
    .ewm-analytics-banner a{color:#f4ce78;text-decoration:underline}
    .ewm-analytics-actions{display:flex;gap:10px;flex-wrap:wrap}
    .ewm-analytics-actions button{font:inherit;font-size:14px;font-weight:700;padding:9px 13px;border-radius:9px;cursor:pointer;min-height:40px;border:1px solid #a6bacb}
    .ewm-analytics-allow{background:#f4ce78;color:#11263d}
    .ewm-analytics-decline{background:#fff;color:#11263d}
    .ewm-analytics-manage{border:0;background:transparent;color:inherit;font:inherit;text-decoration:underline;cursor:pointer;padding:0}
    .ewm-analytics-actions button:focus-visible,.ewm-analytics-manage:focus-visible{outline:3px solid #f4ce78;outline-offset:3px}
    @media(max-width:460px){.ewm-analytics-banner{bottom:7px;left:7px;right:7px;padding:12px}.ewm-analytics-banner p{font-size:14px}}
  `;
  document.head.appendChild(style);
  let banner = null;
  function closeBanner() { if (banner) { banner.remove(); banner = null; } }
  function setChoice(choice) {
    currentChoice = choice;
    try { localStorage.setItem(choiceKey, choice); } catch {}
    closeBanner();
    if (choice === "yes") enableAnalytics();
    else if (choice === "no" && started) {
      // After a visitor withdraws consent, do not continue emitting events
      // from the tag already loaded in this document.
      if (typeof window.gtag === "function")
        window.gtag("consent", "update", {
          analytics_storage: "denied", ad_storage: "denied",
          ad_user_data: "denied", ad_personalization: "denied"
        });
      location.reload();
    }
  }
  function showBanner() {
    if (banner || privacySignal) return;
    banner = document.createElement("section");
    banner.className = "ewm-analytics-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Website analytics choice");
    const message = document.createElement("p");
    message.append(document.createTextNode("Can we count visits to improve this website? If you choose Yes, Google Analytics measures visits to public pages. We do not send your name, bill or enquiry details. "));
    const link = document.createElement("a");
    link.href = "/privacy/";
    link.textContent = "Read about privacy";
    message.appendChild(link);
    const actions = document.createElement("div");
    actions.className = "ewm-analytics-actions";
    const yes = document.createElement("button");
    yes.type = "button"; yes.className = "ewm-analytics-allow"; yes.textContent = "Yes, allow analytics";
    yes.addEventListener("click", () => setChoice("yes"));
    const no = document.createElement("button");
    no.type = "button"; no.className = "ewm-analytics-decline"; no.textContent = "No thanks";
    no.addEventListener("click", () => setChoice("no"));
    actions.append(yes, no);
    banner.append(message, actions);
    document.body.appendChild(banner);
  }
  const footer = document.querySelector(".ewm-footer-legal, footer");
  if (footer && !privacySignal) {
    const manage = document.createElement("button");
    manage.type = "button";
    manage.className = "ewm-analytics-manage";
    manage.textContent = "Analytics choices";
    manage.addEventListener("click", showBanner);
    footer.appendChild(manage);
  }
  if (currentChoice === "yes") enableAnalytics();
  else if (currentChoice !== "no" && !privacySignal) showBanner();
})();
