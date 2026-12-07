// Preserve established inbound enquiry links after moving the form to /free-assessment/.
// Only a legacy assessment continuation redirects; ordinary homepage visits stay put.
const legacyAssessmentParams = new URLSearchParams(location.search);
if (location.pathname === "/" && (legacyAssessmentParams.get("request") === "assessment" || ["quick","detailed"].includes(legacyAssessmentParams.get("from")))) {
  location.replace("/free-assessment/" + location.search + "#enquire");
}

const year = document.querySelector("#year");
if (year) year.textContent = String(new Date().getFullYear());

const quickForm = document.querySelector("#quick-calculator");
const estimate = document.querySelector("#estimate");
const estimateActions = document.querySelector("#estimate-actions");
const carryLink = document.querySelector("#carry-to-enquiry");
const form = document.querySelector("#enquiry-form");
const phoneInput = form?.elements.namedItem('phone');
const contactPreferenceInput = form?.elements.namedItem('contact_preference');
function updatePhoneRequirement() {
  if (phoneInput && contactPreferenceInput) phoneInput.required = ['phone', 'sms'].includes(contactPreferenceInput.value);
}
contactPreferenceInput?.addEventListener('change', updatePhoneRequirement);
updatePhoneRequirement();
const savedInputsKey = "ewm_quick_check_v1";
const pendingEnquiryKey = "ewm_pending_enquiry_v1";
const privateReferenceHandoffKey = "ewm_private_reference_handoff_v1";
// A reference is never placed in a public URL. Same-tab private-page links
// pass it through one-use session storage; manual entry works if blocked.
function handoffPrivateReference(link, reference) {
  if (!link || !/^EWM-[0-9A-F]{10}$/.test(String(reference || ""))) return;
  link.addEventListener("click", () => {
    try { sessionStorage.setItem(privateReferenceHandoffKey, reference); } catch {}
  });
}
let pendingEnquiryMemory = null;
const propertyTypeSelect = form?.elements.namedItem("property_type");
const optionalPropertyDetails = document.querySelector("#optional-property-details");
const singleSiteFields = document.querySelector("#single-site-fields");
const multiSiteFields = document.querySelector("#multi-site-fields");
const multiSiteList = document.querySelector("#multi-site-list");
const addSiteButton = document.querySelector("#add-site");

function createSiteField(labelText, control) {
  const label = document.createElement("label");
  label.append(document.createTextNode(labelText), control);
  return label;
}

function addSiteCard() {
  if (!multiSiteList || multiSiteList.children.length >= 10) return;
  const card = document.createElement("fieldset");
  card.className = "multi-site-card";
  card.dataset.site = "true";
  const legend = document.createElement("legend");
  legend.textContent = `Site ${multiSiteList.children.length + 1}`;
  const type = document.createElement("select");
  type.name = "site_property_type";
  type.required = true;
  const choices = [["", "Choose a site type"], ["home", "House"], ["apartment", "Apartment or unit"], ["business", "Business"], ["farm", "Farm"], ["club", "Club or community site"], ["other", "Other or not sure"]];
  for (const [value, textValue] of choices) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = textValue;
    type.append(option);
  }
  const name = document.createElement("input");
  name.name = "site_property_name";
  name.maxLength = 120;
  name.autocomplete = "organization-title";
  name.placeholder = "e.g. Main workshop";
  const address = document.createElement("input");
  address.name = "site_property_address";
  address.maxLength = 160;
  address.autocomplete = "street-address";
  const suburb = document.createElement("input");
  suburb.name = "site_property_suburb";
  suburb.maxLength = 100;
  suburb.autocomplete = "address-level2";
  const state = document.createElement("select");
  state.name = "site_property_state";
  for (const [value, label] of [["", "Choose if known"], ["ACT", "ACT"], ["NSW", "NSW"], ["NT", "NT"], ["QLD", "QLD"], ["SA", "SA"], ["TAS", "TAS"], ["VIC", "VIC"], ["WA", "WA"]]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    state.append(option);
  }
  const postcode = document.createElement("input");
  postcode.name = "site_postcode";
  postcode.inputMode = "numeric";
  postcode.pattern = "[0-9]{4}";
  postcode.maxLength = 4;
  postcode.autocomplete = "postal-code";
  postcode.placeholder = "e.g. 2000";
  const addressGroup = document.createElement("div");
  addressGroup.className = "multi-site-grid";
  addressGroup.append(createSiteField("Site type", type), createSiteField("Site name (optional)", name), createSiteField("Street address (optional)", address), createSiteField("Suburb or town (optional)", suburb), createSiteField("State or territory (optional)", state), createSiteField("Postcode (optional)", postcode));
  const cardActions = document.createElement("div");
  cardActions.className = "multi-site-card-actions";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button secondary";
  remove.textContent = "Remove this site";
  remove.addEventListener("click", () => { card.remove(); refreshSiteCards(); });
  cardActions.append(remove);
  card.append(legend, addressGroup, cardActions);
  for (const control of [type, name, address, suburb, state, postcode]) control.addEventListener("input", validateMultiSites);
  multiSiteList.append(card);
  refreshSiteCards();
}

function refreshSiteCards() {
  if (!multiSiteList || !addSiteButton) return;
  [...multiSiteList.children].forEach((card, index) => {
    card.querySelector("legend").textContent = `Site ${index + 1}`;
    const remove = card.querySelector("button");
    remove.hidden = multiSiteList.children.length <= 2;
  });
  addSiteButton.disabled = multiSiteList.children.length >= 10;
  validateMultiSites();
}

function validateMultiSites() {
  if (!propertyTypeSelect || propertyTypeSelect.value !== "multi_site" || !multiSiteList) return;
  const cards = [...multiSiteList.children];
  const locations = cards.map(card => {
    const name = card.querySelector('[name="site_property_name"]').value.trim();
    const address = card.querySelector('[name="site_property_address"]').value.trim();
    const parts = [name, address,
      card.querySelector('[name="site_property_suburb"]').value,
      card.querySelector('[name="site_property_state"]').value,
      card.querySelector('[name="site_postcode"]').value,
    ].map(part => part.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-AU"));
    return { hasIdentity: Boolean(name || address), key: parts.join("|") };
  });
  const incomplete = cards.length < 2 || locations.some(location => !location.hasIdentity);
  const duplicate = !incomplete && new Set(locations.map(location => location.key)).size !== locations.length;
  const message = incomplete
    ? "Add at least two locations, and enter a site name or street address for each."
    : duplicate
    ? "These locations appear to be duplicates. Check the names and addresses, then try again."
    : "";
  propertyTypeSelect.setCustomValidity(message);
}

function syncSiteFields() {
  if (!propertyTypeSelect || !singleSiteFields || !multiSiteFields) return;
  const multiple = propertyTypeSelect.value === "multi_site";
  if (multiple && optionalPropertyDetails) optionalPropertyDetails.open = true;
  singleSiteFields.hidden = multiple;
  for (const control of singleSiteFields.querySelectorAll("input,select")) control.disabled = multiple;
  multiSiteFields.hidden = !multiple;
  if (multiple && multiSiteList && multiSiteList.children.length === 0) { addSiteCard(); addSiteCard(); }
  if (!multiple && multiSiteList) multiSiteList.replaceChildren();
  propertyTypeSelect.setCustomValidity("");
  if (multiple) validateMultiSites();
}

propertyTypeSelect?.addEventListener("change", syncSiteFields);
form?.addEventListener("invalid", event => {
  if (optionalPropertyDetails?.contains(event.target)) optionalPropertyDetails.open = true;
}, true);
addSiteButton?.addEventListener("click", addSiteCard);
form?.addEventListener("reset", () => setTimeout(syncSiteFields, 0));
syncSiteFields();

for(const card of document.querySelectorAll("[data-quick-property]")){
  card.addEventListener("click",()=>{
    const type=quickForm?.elements.namedItem("property_type");
    const property=card.getAttribute("data-quick-property");
    if(type&&property){
      type.value=property;
      type.dispatchEvent(new Event("change",{bubbles:true}));
    }
  });
}

const quickCheckEvent = (name) => {
  if (!["calculator_start", "calculator_complete", "calculator_error", "assessment_selected", "sunspot_selected", "contact_selected", "detailed_calculator_selected", "battery_comparison_selected", "detailed_calculator_start", "detailed_calculator_complete", "detailed_calculator_error"].includes(name)) return;
  const eventId = globalThis.crypto?.randomUUID?.();
  fetch("/api/analytics", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event_name: name, event_id: eventId }),
    keepalive: true,
  }).catch(() => {});
};

function addEstimateMetric(label, value) {
  const card = document.createElement("div");
  card.className = "estimate-card";
  const name = document.createElement("span");
  name.textContent = label;
  const result = document.createElement("strong");
  result.textContent = value;
  card.append(name, result);
  estimate.append(card);
}

function renderLimited(data) {
  estimate.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = "A personal review is the right next step.";
  estimate.append(heading);
  if (Number.isFinite(data?.annual_bill_aud) && data.annual_bill_aud > 0) {
    const annualBill = document.createElement("p");
    annualBill.className = "estimate-bill";
    annualBill.textContent = `Based on the bill you entered, your current electricity spending is approximately ${money(data.annual_bill_aud)} a year. This is an annualised bill amount, not a solar saving.`;
    estimate.append(annualBill);
  }
  const explanation = document.createElement("p");
  explanation.textContent = data?.message || "The available details are not enough for a reliable solar estimate. Please request a bill-backed review.";
  estimate.append(explanation);
  estimateActions.hidden = false;
}

function renderBillComparisonChart(currentAnnualBill,remainingRange){
  if(!Number.isFinite(currentAnnualBill)||currentAnnualBill<=0||!Array.isArray(remainingRange)||remainingRange.length!==2)return;
  const [low,high]=remainingRange;
  if(!Number.isFinite(low)||!Number.isFinite(high)||low<0||high<low)return;
  const midpoint=(low+high)/2;
  const scale=Math.max(currentAnnualBill,midpoint,1);
  const figure=document.createElement("figure");
  figure.className="visual-bill-chart";
  const caption=document.createElement("figcaption");
  caption.textContent="Your annual electricity bill · indicative comparison";
  figure.append(caption);
  for(const [label,value,kind] of [["Current bill",currentAnnualBill,"current"],["With solar (indicative)",midpoint,"possible"]]){
    const row=document.createElement("div");row.className="visual-chart-row";
    const heading=document.createElement("span");heading.textContent=label;
    const track=document.createElement("div");track.className="visual-chart-track";
    const bar=document.createElement("div");bar.className="visual-chart-bar visual-chart-"+kind;
    bar.style.width=(100*value/scale).toFixed(1)+"%";
    track.append(bar);
    const amount=document.createElement("strong");amount.textContent=money(Math.round(value));
    row.append(heading,track,amount);figure.append(row);
  }
  const note=document.createElement("p");note.className="micro";
  note.textContent="The second bar uses the midpoint of the modelled remaining-bill range, not a guarantee or formal quote.";
  figure.append(note);estimate.append(figure);
}

function renderEstimate(data) {
  estimate.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = data.existing_pv_comparison ? "Your preliminary solar upgrade comparison" : "Your preliminary solar comparison";
  const bill = document.createElement("p");
  bill.className = "estimate-bill";
  bill.textContent = `Your current bill annualises to about ${money(data.annual_bill_aud)} per year.`;
  estimate.append(heading, bill);
  if (Array.isArray(data.annual_consumption_range_kwh) && data.annual_consumption_range_kwh.length === 2) {
    addEstimateMetric("Estimated annual electricity use", `${number(data.annual_consumption_range_kwh[0])}–${number(data.annual_consumption_range_kwh[1])} kWh / year`);
  }
  if (Array.isArray(data.solar_self_consumption_range_kwh) && data.solar_self_consumption_range_kwh.length === 2) {
    addEstimateMetric("Estimated solar used at your property", `${number(data.solar_self_consumption_range_kwh[0])}–${number(data.solar_self_consumption_range_kwh[1])} kWh / year`);
  }
  addEstimateMetric("Estimated annual bill saving", `${money(data.annual_savings_range_aud[0])}–${money(data.annual_savings_range_aud[1])} / year`);
  const addedSize = `${data.system_size_range_kw[0]}–${data.system_size_range_kw[1]} kW`;
  const sizeLabel = data.existing_pv_comparison && data.total_system_size_range_kw
    ? `+${addedSize} additional (about ${data.total_system_size_range_kw[0]}–${data.total_system_size_range_kw[1]} kW total)`
    : addedSize;
  addEstimateMetric(data.existing_pv_comparison ? "Indicative additional solar size" : "Starting solar size", sizeLabel);
  addEstimateMetric("Indicative installed price", `${money(data.installed_price_range_aud[0])}–${money(data.installed_price_range_aud[1])}`);
  addEstimateMetric("Estimated solar generation", `${number(data.solar_generation_range_kwh[0])}–${number(data.solar_generation_range_kwh[1])} kWh / year`);
  addEstimateMetric("Possible remaining annual bill", `${money(data.remaining_bill_range_aud[0])}–${money(data.remaining_bill_range_aud[1])}`);
  renderBillComparisonChart(data.annual_bill_aud,data.remaining_bill_range_aud);

  const seasonal = data.monthly_generation_ranges_kwh?.option_a || [];
  if (seasonal.length === 12) {
    const seasonality = document.createElement("section");
    seasonality.className = "monthly-generation";
    const title = document.createElement("h4");
    title.textContent = "How local solar production changes by month";
    const detail = document.createElement("p");
    detail.textContent = "Indicative generation for the smaller solar option, using PVGIS monthly solar-resource data. The savings range matches production to an even monthly share of annual use; your actual seasonal use is not known, so this is not a monthly bill forecast.";
    const months = document.createElement("ul");
    for (const item of seasonal) {
      const row = document.createElement("li");
      row.textContent = `${item.month}: ${number(item.low_kwh)}–${number(item.high_kwh)} kWh`;
      months.append(row);
    }
    seasonality.append(title, detail, months);
    estimate.append(seasonality);
  }

  const note = document.createElement("p");
  note.className = "estimate-note";
  note.textContent = `Location-based yield uses the ABS postcode-area centre and PVGIS ERA5 data. Annual electricity use is inferred from your bill and broad tariff assumptions; solar used on site is estimated from your selected usage pattern and cannot show the timing of your actual generation and demand. The price range uses ${data.price_benchmark_city} market benchmarks dated ${data.price_benchmark_date}; GST and the federal solar STC discount are already included in that benchmark. This is not a roof design, installer quote, grant assessment or guaranteed saving. Your actual tariff, daytime load, roof orientation, shade, network limits and installation conditions may change the result. A useful battery comparison also needs a usable battery capacity and installed battery quote; for an existing solar system, include its last 12 months of generation and grid exports. If these details are unknown, no battery savings or payback will be estimated. The detailed calculator lets you enter the details you know.`;
  estimate.append(note);
  if (data.existing_pv_comparison) {
    const existingNote = document.createElement("p");
    existingNote.className = "estimate-note";
    existingNote.textContent = `Upgrade comparison uses your reported ${number(data.existing_pv_generation_kwh)} kWh annual generation, ${number(data.existing_pv_export_kwh)} kWh annual exports and ${data.existing_pv_size_kw} kW existing system. Export credits, grid-use rates and timing are estimated with wide ranges; check every figure against your bill and inverter report. This is a low-confidence screening result, not an approved design.`;
    estimate.append(existingNote);
  }

  const battery = document.createElement("p");
  battery.className = "battery-note";
  battery.textContent = data.battery.message;
  estimate.append(battery);

  const source = document.createElement("p");
  source.className = "source-note";
  source.append("Sources: ");
  source.append(makeLink("European Commission PVGIS API", "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-6/using-pvgis_en"));
  source.append(" · ");
  source.append(makeLink("ABS Postal Areas 2021", "https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-3-july-2021-june-2026/access-and-downloads/digital-boundary-files"));
  source.append(" · ");
  source.append(makeLink("September 2026 installed-price benchmark", "https://solaranswers.com.au/guides/how-much-does-solar-cost"));
  source.append(" · ");
  source.append(makeLink("Data sources and attribution", "/ATTRIBUTION.md"));
  estimate.append(source);
  estimateActions.hidden = false;
}

function makeLink(label, href) {
  const link = document.createElement("a");
  link.textContent = label;
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function money(value) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 }).format(value);
}

function number(value) {
  return new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 }).format(value);
}

const readSessionJson = (key) => {
  try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch { return null; }
};
const readDetailedCalculatorInput = () => {
  const current = readSessionJson("ewm_detailed_check_v2");
  if (current && typeof current === "object" && !Array.isArray(current) &&
      current.input && typeof current.input === "object" && !Array.isArray(current.input)) return current.input;
  const legacy = readSessionJson("ewm_detailed_check_v1");
  return legacy && typeof legacy === "object" && !Array.isArray(legacy) ? legacy : null;
};

function assessmentSectorMatchesPropertyType(propertyType, propertySector) {
  if (!propertyType || !propertySector) return true;
  const compatible = {
    home: ["residential"],
    apartment: ["apartment"],
    business: ["small_business", "commercial", "manufacturing"],
    farm: ["farm_rural"],
    club: ["sporting", "community", "public_facility"],
    community: ["sporting", "community", "public_facility"],
    multi_site: ["multi_site"],
    other: ["other"],
  };
  return (compatible[propertyType] || []).includes(propertySector);
}

const carryQuickInputsToEnquiry = () => {
  try {
    const quick = readSessionJson(savedInputsKey);
    const detailed = readDetailedCalculatorInput();
    // Only carry the details from the visitor's chosen journey, never an older unrelated result.
    const sourceMode = new URLSearchParams(location.search).get("from");
    const source = sourceMode === "detailed" ? detailed : sourceMode === "quick" ? quick : null;
    if (!source) return;
    if (optionalPropertyDetails && (source.postcode || source.property_sector)) optionalPropertyDetails.open = true;
    const postcode = form?.elements.namedItem("postcode");
    if (postcode && !postcode.value) postcode.value = source.postcode || "";
    const propertyType = form?.elements.namedItem("property_type");
    const requestedPropertyType = source.property_type || "";
    const normalizedPropertyType = requestedPropertyType === "community" ? "club" : requestedPropertyType;
    if (propertyType && !propertyType.value) propertyType.value = normalizedPropertyType;
    const propertySector = form?.elements.namedItem("property_sector");
    const requestedSector = source.property_sector || "";
    const sectorMatchesType = assessmentSectorMatchesPropertyType(propertyType?.value || normalizedPropertyType, requestedSector);
    if (propertySector && !propertySector.value && sectorMatchesType) propertySector.value = requestedSector;
    const message = form?.elements.namedItem("message");
    if (!message) return;
    const types = { home: "house", apartment: "apartment or unit", business: "business", farm: "farm", community: "club or community site" };
    const lines = ["Energy details shared for a personal assessment:"];
    if (source.property_type) lines.push("Property: " + (types[source.property_type] || source.property_type));
    if (requestedSector && sectorMatchesType) lines.push("Property sector: " + requestedSector);
    else if (requestedSector) lines.push("Calculator property sector: " + requestedSector + " (needs confirmation because it does not match the selected property type).");
    if (source.postcode) lines.push("Postcode: " + source.postcode);
    if (sourceMode === "detailed" && detailed) {
      if (detailed.bill_total && detailed.bill_days) lines.push("Bill: $" + detailed.bill_total + " over " + detailed.bill_days + " days");
      if (detailed.kwh_period) lines.push("Usage: " + detailed.kwh_period + " kWh for that bill");
      if (detailed.tariff_type) lines.push("Tariff: " + detailed.tariff_type);
      if (detailed.usage_timing) lines.push("Usage timing: " + detailed.usage_timing);
      if (detailed.existing_solar) lines.push("Existing solar: " + detailed.existing_solar);
      const existingPvDetails = [
        ["existing_pv_size_kw", "Existing PV capacity", "kW"],
        ["existing_pv_generation_kwh", "Existing PV generation (last 12 months)", "kWh"],
        ["existing_pv_export_kwh", "Existing solar exports (last 12 months)", "kWh"],
      ];
      for (const [key, label, unit] of existingPvDetails) {
        if (detailed[key] !== null && detailed[key] !== undefined && detailed[key] !== "") lines.push(label + ": " + detailed[key] + " " + unit);
      }
      if (detailed.battery_status) lines.push("Battery: " + detailed.battery_status);
      if (detailed.future_loads) lines.push("Future loads: " + detailed.future_loads);
      if (detailed.battery_interest) lines.push("Battery interest: " + detailed.battery_interest);
      if (detailed.battery_usable_kwh) lines.push("Usable battery capacity: " + detailed.battery_usable_kwh + " kWh");
      if (detailed.battery_quote_aud) lines.push("Entered battery quote: $" + detailed.battery_quote_aud);
      if (detailed.battery_install_date) lines.push("Battery installation date: " + detailed.battery_install_date);
      if (detailed.daily_supply_charge !== null && detailed.daily_supply_charge !== undefined && detailed.daily_supply_charge !== "") lines.push("Daily supply charge: $" + detailed.daily_supply_charge);
      if (detailed.flat_rate !== null && detailed.flat_rate !== undefined && detailed.flat_rate !== "") lines.push("Flat usage rate: $" + detailed.flat_rate + "/kWh");
      if (detailed.peak_rate !== null && detailed.peak_rate !== undefined && detailed.peak_rate !== "") lines.push("Peak rate: $" + detailed.peak_rate + "/kWh");
      if (detailed.offpeak_rate !== null && detailed.offpeak_rate !== undefined && detailed.offpeak_rate !== "") lines.push("Off-peak rate: $" + detailed.offpeak_rate + "/kWh");
      if (detailed.controlled_rate !== null && detailed.controlled_rate !== undefined && detailed.controlled_rate !== "") lines.push("Controlled-load rate: $" + detailed.controlled_rate + "/kWh");
      if (detailed.peak_usage_share_percent !== null && detailed.peak_usage_share_percent !== undefined && detailed.peak_usage_share_percent !== "") lines.push("Peak usage share: " + detailed.peak_usage_share_percent + "%");
      if (detailed.controlled_usage_share_percent !== null && detailed.controlled_usage_share_percent !== undefined && detailed.controlled_usage_share_percent !== "") lines.push("Controlled-load usage share: " + detailed.controlled_usage_share_percent + "%");
      if (detailed.demand_charge_aud_per_kw !== null && detailed.demand_charge_aud_per_kw !== undefined && detailed.demand_charge_aud_per_kw !== "") lines.push("Demand charge: $" + detailed.demand_charge_aud_per_kw + " per kW");
      if (detailed.demand_period) lines.push("Demand period: " + detailed.demand_period);
      if (detailed.peak_demand_kw !== null && detailed.peak_demand_kw !== undefined && detailed.peak_demand_kw !== "") lines.push("Billed peak demand: " + detailed.peak_demand_kw + " kW");
      if (detailed.fit_rate !== null && detailed.fit_rate !== undefined && detailed.fit_rate !== "") lines.push("Feed-in tariff: $" + detailed.fit_rate + "/kWh");
      if (detailed.solar_replacement_cost_aud && detailed.solar_replacement_year) lines.push("Entered solar replacement: $" + detailed.solar_replacement_cost_aud + " in year " + detailed.solar_replacement_year);
      if (detailed.battery_replacement_cost_aud && detailed.battery_replacement_year) lines.push("Entered battery replacement: $" + detailed.battery_replacement_cost_aud + " in year " + detailed.battery_replacement_year);
    } else {
      if (quick.bill) lines.push("Bill: $" + quick.bill + " " + quick.billing_frequency);
      if (quick.usage_timing) lines.push("Usage timing: " + quick.usage_timing);
      if (quick.existing_solar) lines.push("Existing solar: " + quick.existing_solar);
      if (quick.existing_solar === "yes") {
        const existingPvDetails = [
          ["existing_pv_size_kw", "Existing PV capacity", "kW"],
          ["existing_pv_generation_kwh", "Existing PV generation (last 12 months)", "kWh"],
          ["existing_pv_export_kwh", "Existing solar exports (last 12 months)", "kWh"],
        ];
        for (const [key, label, unit] of existingPvDetails) {
          if (quick[key] !== undefined && quick[key] !== "") lines.push(`${label}: ${quick[key]} ${unit}`);
        }
      }
      if (quick.annual_bill_estimate) lines.push("Annual bill estimate: about $" + Number(quick.annual_bill_estimate).toLocaleString("en-AU"));
      if (quick.estimate) lines.push("Online estimate model: " + quick.estimate.model_version + "; indicative annual saving $" + quick.estimate.annual_savings_range_aud.join("–"));
    }
    if (!message.value.includes("Energy details shared for a personal assessment:")) {
      const existingMessage = message.value.trim();
      const separator = existingMessage ? "\n\n" : "";
      const maxLength = Number(message.maxLength) > 0 ? Number(message.maxLength) : 2000;
      let available = maxLength - existingMessage.length - separator.length - 2;
      const carried = [];
      for (const line of lines) {
        const additionLength = (carried.length ? 2 : 0) + line.length;
        if (additionLength > available) break;
        carried.push(line);
        available -= additionLength;
      }
      if (carried.length) message.value = existingMessage + separator + carried.join("; ") + "\n\n";
    }
  } catch {}
};

if (quickForm) {
  estimateActions?.addEventListener("click", event => {
    if (event.target.closest("a[href]") && !estimateActions.hidden) window.EWMAnalytics?.trackAction?.("quick_check_next_action");
  });
  let started = false;
  let invalidReported = false;
  quickForm.addEventListener("focusin", () => {
    if (!started) {
      started = true;
      quickCheckEvent("calculator_start");
    }
  });
  const existingSolarSelect = quickForm.querySelector('[name="existing_solar"]');
  const propertyTypeSelect = quickForm.querySelector('[name="property_type"]');
  const existingSolarDetails = quickForm.querySelector("#existing-solar-details");
  const existingSolarInputs = [...(existingSolarDetails?.querySelectorAll("input") || [])];
  const updateExistingSolarFields = () => {
    // These optional readings only support the current residential screening model.
    // Non-home customers get sector-specific next steps without a home-size input cap.
    const show = existingSolarSelect?.value === "yes" && propertyTypeSelect?.value === "home";
    if (existingSolarDetails) existingSolarDetails.hidden = !show;
    for (const input of existingSolarInputs) {
      input.required = false;
      input.disabled = !show;
    }
  };
  existingSolarSelect?.addEventListener("change", updateExistingSolarFields);
  propertyTypeSelect?.addEventListener("change", updateExistingSolarFields);
  updateExistingSolarFields();
  // Only anonymous quick-check inputs are stored, including when the network fails.
  // Edits replace any earlier estimate, preventing stale calculator-to-enquiry context.
  const persistQuickInputs = () => {
    try {
      sessionStorage.setItem(savedInputsKey, JSON.stringify(Object.fromEntries(new FormData(quickForm).entries())));
    } catch { /* Private browsing can disable storage. */ }
  };
  quickForm.addEventListener("input", () => { invalidReported = false; persistQuickInputs(); });
  quickForm.addEventListener("change", persistQuickInputs);
  quickForm.addEventListener("invalid", () => {
    if (!invalidReported) {
      invalidReported = true;
      quickCheckEvent("calculator_error");
    }
  }, true);
  quickForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!quickForm.reportValidity()) return;
    const values = Object.fromEntries(new FormData(quickForm).entries());
    persistQuickInputs();
    const submit = quickForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    estimate.replaceChildren();
    estimate.textContent = "Checking postcode solar performance and building a preliminary range…";
    estimateActions.hidden = true;
    document.querySelector("#detailed-calculator-link")?.removeAttribute("hidden");
    try {
      const response = await fetch("/api/solar-estimate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          property_type: values.property_type,
          property_sector: values.property_sector || undefined,
          postcode: values.postcode,
          bill: values.bill,
          billing_frequency: values.billing_frequency,
          usage_timing: values.usage_timing,
          existing_solar: values.existing_solar,
          existing_pv_size_kw: values.existing_pv_size_kw ? Number(values.existing_pv_size_kw) : null,
          existing_pv_generation_kwh: values.existing_pv_generation_kwh ? Number(values.existing_pv_generation_kwh) : null,
          existing_pv_export_kwh: values.existing_pv_export_kwh ? Number(values.existing_pv_export_kwh) : null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The solar estimate is temporarily unavailable.");
      values.annual_bill_estimate = data.annual_bill_aud || null;
      values.estimate = data.status === "estimate" ? data : null;
      try { sessionStorage.setItem(savedInputsKey, JSON.stringify(values)); } catch {}
      if (data.status === "limited") renderLimited(data);
      else renderEstimate(data);
      quickCheckEvent("calculator_complete");
      if (data.status === "estimate" || data.status === "limited") window.EWMAnalytics?.trackAction?.("quick_check_result");
    } catch (error) {
      quickCheckEvent("calculator_error");
      estimate.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error instanceof Error ? error.message : "The solar estimate is temporarily unavailable. Please try again or request a personal assessment.";
      estimate.append(message);
      estimateActions.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
  document.querySelector("#sunspot-link")?.addEventListener("click", () => quickCheckEvent("sunspot_selected"));
  document.querySelector("#detailed-calculator-link")?.addEventListener("click", () => quickCheckEvent("detailed_calculator_selected"));
  document.querySelector("#battery-comparison-link")?.addEventListener("click", () => quickCheckEvent("battery_comparison_selected"));
}

const continuation = new URLSearchParams(location.search);
// Manychat's Free plan cannot be assumed to sync conversations to the CRM.
// Only a person who chooses to submit THIS existing form creates an enquiry.
// No external Messenger contact identifiers, cookies or opt-ins are imported.
// Accept only the exact, publicly documented CHECK campaign pairs.
const campaignSource=continuation.get("utm_source");
const campaignMedium=continuation.get("utm_medium");
const campaignName=continuation.get("utm_campaign");
const facebookCheckReferral=campaignSource==="manychat"&&
 campaignMedium==="messenger"&&campaignName==="fb_check_v1";
const instagramCheckReferral=campaignSource==="instagram"&&
 campaignMedium==="dm"&&campaignName==="ig_check_v1";
const messengerPilotReferral=facebookCheckReferral||instagramCheckReferral?
 {utm_source:campaignSource,utm_medium:campaignMedium,utm_campaign:campaignName}:null;
if(form&&messengerPilotReferral){
 const note=document.createElement("p");
 note.className="form-help";
 note.textContent="Welcome from Energy With Mark "+
  (instagramCheckReferral?"on Instagram":"on Facebook Messenger")+". "+
  "You can request free energy advice here. Only the details you choose to submit "+
  "will be sent to Energy With Mark.";
 form.before(note);
}
const interestChoice = form?.elements.namedItem("interest");
// A linked property type is a public, non-sensitive choice.
const requestedQuickProperty = continuation.get("property");
if (quickForm && ["home","apartment","business","farm","community","other"].includes(requestedQuickProperty)) {
 const control = quickForm.elements.namedItem("property_type");
 if (control) { control.value = requestedQuickProperty; control.dispatchEvent(new Event("change", {bubbles:true})); }
}
const assessmentPathNote = document.querySelector("#assessment-path-note");
const assessmentAiChoice = document.querySelector("#assessment-ai-choice");
const enquirySubmitButton = form?.querySelector('button[type="submit"]');
function updateAssessmentChoice() {
  const selected = interestChoice?.value === "Free personal energy assessment";
  if (assessmentPathNote) assessmentPathNote.hidden = !selected;
  if (assessmentAiChoice) assessmentAiChoice.hidden = !selected;
  if (enquirySubmitButton) enquirySubmitButton.textContent = selected ? "Request my free assessment" : "Send enquiry";
}
if (continuation.get("request") === "assessment" && interestChoice) {
  interestChoice.value = "Free personal energy assessment";
}
interestChoice?.addEventListener("change", updateAssessmentChoice);
updateAssessmentChoice();
if (continuation.get("from") === "quick" && form) {
 carryQuickInputsToEnquiry();
 if (continuation.get("request") === "assessment" && interestChoice) {
  interestChoice.value = "Free personal energy assessment";
  updateAssessmentChoice();
 }
}
if (continuation.get("from") === "detailed") {
  carryQuickInputsToEnquiry();
  if (continuation.get("next") !== "contact") quickCheckEvent("assessment_selected");
}
carryLink?.addEventListener("click", () => {
  carryQuickInputsToEnquiry();
  if (interestChoice) interestChoice.value = "Free personal energy assessment";
  updateAssessmentChoice();
  quickCheckEvent("assessment_selected");
});
document.querySelectorAll(".contact-choice").forEach(link => link.addEventListener("click", () => {
  carryQuickInputsToEnquiry();
  quickCheckEvent("contact_selected");
}));

form?.addEventListener("submit", async event => {
  event.preventDefault();
  const result = form.querySelector(".form-result");
  if (!form.reportValidity()) return;
  result.className = "form-result";
  result.textContent = "Sending your enquiry…";
  const values = Object.fromEntries(new FormData(form).entries());
  const intake = { ...values };
  if(messengerPilotReferral)intake.social_referral=messengerPilotReferral;
  if (propertyTypeSelect?.value === "multi_site" && multiSiteList) {
    validateMultiSites();
    if (!form.reportValidity()) return;
    intake.properties = [...multiSiteList.children].map(card => ({
      property_type: card.querySelector('[name="site_property_type"]').value,
      property_name: card.querySelector('[name="site_property_name"]').value,
      property_address: card.querySelector('[name="site_property_address"]').value,
      property_suburb: card.querySelector('[name="site_property_suburb"]').value,
      property_state: card.querySelector('[name="site_property_state"]').value,
      postcode: card.querySelector('[name="site_postcode"]').value,
    }));
    for (const key of Object.keys(intake)) if (key.startsWith("site_")) delete intake[key];
  }
  const submitButton = form.querySelector('button[type="submit"]');
  const payloadHashBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(intake)));
  const payloadHash = Array.from(new Uint8Array(payloadHashBytes), byte => byte.toString(16).padStart(2, "0")).join("");
  let pending = pendingEnquiryMemory;
  try { pending = JSON.parse(sessionStorage.getItem(pendingEnquiryKey) || "null") || pendingEnquiryMemory; } catch {}
  if (pending && (typeof pending.id !== "string" || pending.payload_hash !== payloadHash)) {
    result.className = "form-result error";
    result.replaceChildren(document.createTextNode("The details changed after a submission attempt with an uncertain result. Retry with the same details to avoid a duplicate. If you intend to send a separate enquiry, choose "));
    const newEnquiry = document.createElement("button");
    newEnquiry.type = "button";
    newEnquiry.className = "button secondary";
    newEnquiry.textContent = "Start a new enquiry";
    newEnquiry.addEventListener("click", () => {
      pendingEnquiryMemory = null;
      try { sessionStorage.removeItem(pendingEnquiryKey); } catch {}
      form.requestSubmit();
    }, { once: true });
    result.append(newEnquiry, document.createTextNode(". No additional enquiry has been submitted yet."));
    return;
  }
  const submissionId = pending?.id ?? crypto.randomUUID();
  pendingEnquiryMemory = { id: submissionId, payload_hash: payloadHash };
  try { sessionStorage.setItem(pendingEnquiryKey, JSON.stringify({ id: submissionId, payload_hash: payloadHash })); } catch {}
  intake.submission_id = submissionId;
  if (submitButton) submitButton.disabled = true;
  try {
    const response = await fetch("/api/enquiries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(intake) });
    const body = await response.json();
    if (!response.ok || body.ok !== true || !/^EWM-[0-9A-F]{10}$/.test(body.reference || "")) {
      throw new Error(body.error || "I could not confirm that your enquiry was saved. Please retry using the same details.");
    }
    // Count only a newly created, successful enquiry; no names, references or bill data.
    if (response.status === 202 && body.ok === true && body.reference && !body.duplicate) {
      window.EWMAnalytics?.trackEnquiryCreated?.(values.interest === "Free personal energy assessment" ? "assessment" : "question", body.reference);
    }
    result.className = "form-result success";
    const progressLink = document.createElement("a");
    progressLink.href = "/progress/";
    handoffPrivateReference(progressLink, body.reference);
    progressLink.textContent = " Check your enquiry progress.";
    if (body.identity_review === true) {
      result.replaceChildren(document.createTextNode(`Thanks — your enquiry is saved as reference ${body.reference}. Mark needs to confirm the customer and site match before linking this request to an existing record. No details have been merged, and Mark has not reviewed the request yet. Please do not submit it again. `), progressLink);
    } else if (intake.interest === "Free personal energy assessment") {
      result.replaceChildren(document.createTextNode(`Thanks — your assessment request is saved as reference ${body.reference}. Mark has not reviewed it yet. The electricity bill is not attached to this request yet; you can send it now or later. `));
      const billInfo = document.createElement("span");
      billInfo.textContent = "Upload up to five supported files at a time using your reference, or email larger files with the reference in the subject.";
      const billLink = document.createElement("a");
      billLink.href = "/bill-upload/";
      handoffPrivateReference(billLink, body.reference);
      billLink.textContent = " Upload bill pages securely.";
      const billEmail = document.createElement("a");
      billEmail.href = "mailto:mark@energywithmark.com.au";
      billEmail.textContent = " Email a larger file (add your reference to the subject).";
      result.append(billInfo, document.createTextNode(" "), billLink, document.createTextNode(" · "), billEmail, document.createTextNode(" "), progressLink);
    } else {
      result.replaceChildren(document.createTextNode(`Thanks — your enquiry is saved as reference ${body.reference}. Mark has not reviewed it yet. We will respond using your selected contact method. `), progressLink);
    }
    form.reset();
    updateAssessmentChoice();
    pendingEnquiryMemory = null;
    try { sessionStorage.removeItem(savedInputsKey); sessionStorage.removeItem(pendingEnquiryKey); } catch {}
  } catch (error) {
    result.className = "form-result error";
    result.textContent = `${error instanceof Error ? error.message : "We could not confirm that the enquiry was saved."} You can retry safely without changing the details.`;
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
});


