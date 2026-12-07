export const INCENTIVE_REVIEWED_ON = "2026-11-04";

export const INCENTIVE_SOURCES = Object.freeze({
  rebatesHub: "https://energywithmark.com.au/learn/rebates-and-incentives/",
  solarGuide: "https://energywithmark.com.au/learn/australian-government-solar-rebates/",
  batteryGuide: "https://energywithmark.com.au/learn/australian-government-battery-rebates/",
  nswGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-nsw/",
  vicGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-victoria/",
  qldGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-queensland/",
  waGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-western-australia/",
  saGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-south-australia/",
  tasGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-tasmania/",
  actGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-act/",
  ntGuide: "https://energywithmark.com.au/learn/solar-battery-rebates-northern-territory/",
  businessGuide: "https://energywithmark.com.au/learn/solar-battery-grants-business/",
  communityGuide: "https://energywithmark.com.au/learn/solar-energy-grants-sporting-clubs/",
  directory: "https://www.energy.gov.au/rebates",
  solarStcs: "https://www.energy.gov.au/rebate-topic/solar-pv",
  solarStcCalculator: "https://cer.gov.au/schemes/renewable-energy-target/small-scale-renewable-energy-scheme/small-scale-technology-certificates/calculate-small-scale-technology-certificate-entitlements",
  batteryProgram: "https://cer.gov.au/schemes/renewable-energy-target/small-scale-renewable-energy-scheme/small-scale-renewable-energy-systems/solar-batteries",
  midScaleSolar: "https://cer.gov.au/schemes/renewable-energy-target/small-scale-renewable-energy-scheme/small-scale-renewable-energy-systems/mid-scale-solar",
  nswHomeEnergySaver: "https://www.energy.nsw.gov.au/households/grants-rebates/home-energy-saver/loans",
  nswBusinessBatteryScheme: "https://www.energy.nsw.gov.au/business-and-industry/programs-grants-and-schemes/business-equipment/batteries-businesses-incentive",
  nswVppIncentive: "https://www.energy.nsw.gov.au/households/grants-rebates/household-energy-saving-upgrades/virtual-power-plant-vpp-incentive",
  waResidentialBatteryScheme: "https://www.wa.gov.au/organisation/energy-policy-wa/wa-residential-battery-scheme",
  qldBatteryBooster: "https://www.qld.gov.au/housing/home-modifications-energy-savings/battery-booster-program",
  qldSolarRenters: "https://www.qld.gov.au/housing/home-energy-savings/supercharged-solar-for-renters",
  ntHomeBusinessBatteryScheme: "https://nt.gov.au/industry/business-grants-funding/home-and-business-battery-scheme",
  actHomeEnergySupport: "https://www.climatechoices.act.gov.au/policy-programs/home-energy-support-rebates-for-homeowners",
  actSustainableHouseholdScheme: "https://www.climatechoices.act.gov.au/policy-programs/sustainable-household-scheme",
  victoriaSolarRebate: "https://www.solar.vic.gov.au/solar-panel-rebate",
  saHomeBatteryScheme: "https://www.energymining.sa.gov.au/consumers/hbs-closed",
  saPoweringBusinessGrant: "https://business.sa.gov.au/programs/powering-business-grants",
  saFederalEnergyAdvice: "https://www.energymining.sa.gov.au/consumers/energy-advisory-service/solar-photovoltaic-systems-and-battery-storage",
  tasEnergySaverLoanSchemeClosure: "https://www.recfit.tas.gov.au/get_involved/news/energy-saver-loan-scheme",
});

function isRealIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function stateForPostcode(postcode) {
  if (!postcode) return null;
  const value = Number(postcode);
  // The current ABS Postal Areas register lists these codes as crossing state
  // or territory borders. A postcode alone cannot safely select one state's incentives.
  if ([872, 2406, 2540, 2611, 2618, 2620, 3644, 3691, 3707, 4375, 4377, 4380, 4383, 4385, 4825].includes(value)) return null;
  if (value >= 800 && value <= 999) return "NT";
  if ((value >= 2600 && value <= 2618) || (value >= 2900 && value <= 2920)) return "ACT";
  if (value >= 2000 && value <= 2999) return "NSW";
  if (value >= 3000 && value <= 3999) return "VIC";
  if (value >= 4000 && value <= 4999) return "QLD";
  if (value >= 5000 && value <= 5999) return "SA";
  if (value >= 6000 && value <= 6999) return "WA";
  if (value >= 7000 && value <= 7999) return "TAS";
  return null;
}

const jurisdictionNames = Object.freeze({
  ACT: "Australian Capital Territory",
  NSW: "New South Wales",
  NT: "Northern Territory",
  QLD: "Queensland",
  SA: "South Australia",
  TAS: "Tasmania",
  VIC: "Victoria",
  WA: "Western Australia",
});

function stateSupport(postcode, propertyType, batteryRequested) {
  const jurisdiction = stateForPostcode(postcode);
  const residential = ["home", "apartment"].includes(propertyType);
  const commercialProperty = ["business", "farm"].includes(propertyType);
  let source = INCENTIVE_SOURCES.directory;
  let officialSources = [{ label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory }];
  let message = postcode
    ? `Postcode ${postcode} maps to ${jurisdictionNames[jurisdiction] || "an unconfirmed jurisdiction"}. Check the official directory for current state and territory programs. The exact council cannot be determined reliably from postcode alone; verify the local council and property address. Household, property, product, timing and prior-claim checks may apply. No program or amount is confirmed or deducted.`
    : "Enter a valid postcode, then check the official government directory for current state, territory and local programs. No program or amount is confirmed or deducted.";
  let status = jurisdiction ? "jurisdiction_and_local_check_required" : postcode ? "jurisdiction_unconfirmed" : "postcode_required";

  if (jurisdiction === "SA" && residential && batteryRequested) {
    source = INCENTIVE_SOURCES.saHomeBatteryScheme;
    officialSources = [
      { label: "South Australian Home Battery Scheme status", url: source },
      { label: "Australian Government Cheaper Home Batteries Program", url: INCENTIVE_SOURCES.batteryProgram },
      { label: "South Australian home solar and batteries advice", url: INCENTIVE_SOURCES.saFederalEnergyAdvice },
    ];
    message = "South Australian residential battery candidate: the former Home Battery Scheme is closed and is not accepting new applications. A separate Australian Government battery incentive may apply; check its current product, installer, site and installation-date rules. Retailer and Virtual Power Plant offers vary and are not a state rebate. This calculator cannot confirm eligibility or an amount and deducts no value. Check the exact council and address for local support.";
    status = "sa_home_battery_scheme_closed_check_federal";
  } else if (jurisdiction === "SA" && commercialProperty) {
    source = INCENTIVE_SOURCES.saPoweringBusinessGrant;
    officialSources = [
      { label: "South Australian Powering Business Grant status", url: source },
      { label: "Australian Government solar and battery schemes", url: commercialProperty && batteryRequested ? INCENTIVE_SOURCES.batteryProgram : INCENTIVE_SOURCES.solarStcCalculator },
    ];
    message = "South Australian business candidate: applications for the Powering Business Grant are closed. The former round covered eligible battery projects and solar installed with battery storage; it did not fund stand-alone solar PV. Do not assume a current state grant or amount. Federal certificate pathways may separately apply, subject to project, product and installation rules; this calculator cannot confirm eligibility or deduct any value. Check the exact council and address for local support.";
    status = "sa_powering_business_grant_closed_check_federal";
  } else if (jurisdiction === "ACT" && residential) {
    source = INCENTIVE_SOURCES.actHomeEnergySupport;
    officialSources = [
      { label: "ACT Home Energy Support", url: source },
      { label: "ACT Sustainable Household Scheme", url: INCENTIVE_SOURCES.actSustainableHouseholdScheme },
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
    ];
    message = "ACT residential candidate: the Home Energy Support Program lists a rooftop-solar rebate of 50% of eligible supply and installation costs, up to $2,500, for qualifying owner-occupiers. ACT residency, an eligible concession card, living in the home, property unimproved-value limits, a workshop and pre-approval are among the checks. A separate Sustainable Household Scheme low-interest loan may be available from $2,000 to $20,000 for eligible energy-efficient products; the published 3% rate and lending criteria apply, and households approved before 1 July 2026 remain subject to the $15,000 lifetime cap. Eligible Home Energy Support participants may instead qualify for a zero-interest loan up to $10,000. Loans are debt, not rebates. This calculator cannot confirm eligibility or calculate the rebate, and deducts no amount. Check the exact council and address for local support.";
    status = "conditional_rebate_up_to_2500_and_separate_loan";
  } else if (jurisdiction === "VIC" && residential) {
    source = INCENTIVE_SOURCES.victoriaSolarRebate;
    officialSources = [
      { label: "Solar Victoria solar-panel rebate", url: source },
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
    ];
    message = "Victoria residential candidate: eligible households may receive a solar-PV rebate of up to $1,400, with an optional interest-free loan up to the rebate amount. From 1 July 2026, Solar Victoria lists a combined household taxable-income cap of $150,000; property value, prior claims, approved retailers and other program rules also apply. Rental properties and homes under construction have separate requirements. This calculator does not know those details, confirm eligibility or deduct a value. Check the exact council and address for local support.";
    status = "conditional_rebate_up_to_1400_and_optional_loan";
  } else if (jurisdiction === "WA" && residential && batteryRequested) {
    source = INCENTIVE_SOURCES.waResidentialBatteryScheme;
    officialSources = [
      { label: "WA Residential Battery Scheme", url: source },
      { label: "Australian Government Cheaper Home Batteries Program", url: INCENTIVE_SOURCES.batteryProgram },
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
    ];
    message = "Western Australian residential battery candidate: the WA Residential Battery Scheme page lists rebate and no-interest-loan applications as open when reviewed on 26 October 2026. It describes a state rebate of up to $1,300 for Synergy customers or $3,800 for Horizon Power customers, capped at 10 kWh usable capacity, and a separate no-interest loan of up to $10,000 for eligible households. The battery must be on the relevant approved lists, the customer must use the relevant electricity retailer and join an eligible Virtual Power Plant, and household/property, installation and product conditions apply. The scheme began on 1 July 2025 and is not retrospective. Loans are debt, not grants. The calculator lacks the retailer, approved-product, VPP, installation and eligibility evidence needed to calculate or confirm any benefit; no value is estimated or deducted. Check current availability and terms with the scheme and installer.";
    status = "conditional_wa_battery_rebate_and_loan";
  } else if (jurisdiction === "QLD" && residential) {
    source = INCENTIVE_SOURCES.qldSolarRenters;
    officialSources = [
      { label: "Queensland Supercharged Solar for Renters", url: source },
      ...(batteryRequested ? [
        { label: "Queensland Battery Booster program status (closed)", url: INCENTIVE_SOURCES.qldBatteryBooster },
        { label: "Australian Government Cheaper Home Batteries Program", url: INCENTIVE_SOURCES.batteryProgram },
      ] : []),
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
    ];
    message = "Queensland residential support candidate (program details reviewed 28 October 2026): eligible individual landlords may apply for the Supercharged Solar for Renters rebate for a currently rented, individually metered Class 1a home (such as a house, duplex or townhouse) with an eligible tenancy. Apartments are generally not eligible. Rebate capacity is the lower of inverter capacity or total panel capacity. Published tiers are $2,500 for at least 3 kW but under 4 kW, $3,000 for at least 4 kW but under 5 kW, and $3,500 for 5 kW or more. The property must be rented for $1,000 or less per week; a fixed-term lease must have at least eight months remaining at final application. Tenant and, where relevant, body-corporate consent, approved products and retailers, an accredited designer/installer, and conditional approval before installation also apply. The calculator does not know landlord, tenancy, consent, product or approval details, so it confirms no eligibility or rebate amount and deducts no value." + (batteryRequested ? " The Queensland Battery Booster rebate is closed to new applications; a separate federal battery certificate pathway may apply subject to current product, installer, capacity and installation-date rules." : "") + " Check current program availability and the exact property requirements with Queensland Government.";
    status = "conditional_qld_solar_for_renters_and_battery_review";
  } else if (jurisdiction === "NT" && residential && batteryRequested) {
    source = INCENTIVE_SOURCES.ntHomeBusinessBatteryScheme;
    officialSources = [
      { label: "NT Home and Business Battery Scheme status", url: source },
      { label: "Australian Government Cheaper Home Batteries Program", url: INCENTIVE_SOURCES.batteryProgram },
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
    ];
    message = "Northern Territory residential battery candidate: the NT Home and Business Battery Scheme reports that its $6 million funding allocation has been reached and it is closed to new grants. An Australian Government battery incentive may be separate; check the current federal program, product, installer, installation date and site requirements. No NT grant under the closed program is available to new applicants; this calculator confirms no federal eligibility or amount and deducts no value.";
    status = "nt_battery_scheme_closed_check_federal";
  } else if (jurisdiction === "TAS") {
    source = INCENTIVE_SOURCES.tasEnergySaverLoanSchemeClosure;
    officialSources = [
      { label: "Tasmania Energy Saver Loan Scheme closure notice", url: source },
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
      ...(batteryRequested ? [{ label: "Australian Government Cheaper Home Batteries Program", url: INCENTIVE_SOURCES.batteryProgram }] : []),
      { label: "Australian Government solar certificate scheme", url: INCENTIVE_SOURCES.solarStcCalculator },
    ];
    message = "Tasmanian solar and battery candidate: the state Energy Saver Loan Scheme closed to new applications on 1 September 2025. Its former interest-free loan is not available to new applicants. This does not rule out other current or local assistance: check the Australian Government rebate directory for current programs. Federal solar certificates or the Cheaper Home Batteries Program may separately apply if the system, product, installer, site and installation date meet their rules. This calculator cannot confirm eligibility or calculate a customer amount and deducts no incentive value. Check the exact council and address for local support.";
    status = "tas_energy_saver_loan_closed_check_federal_and_local";
  } else if (jurisdiction === "NSW" && commercialProperty && batteryRequested) {
    source = INCENTIVE_SOURCES.nswBusinessBatteryScheme;
    officialSources = [
      { label: "NSW Batteries for businesses incentive", url: source },
      { label: "Australian Government Cheaper Home Batteries Program", url: INCENTIVE_SOURCES.batteryProgram },
      { label: "Australian Government solar certificate scheme", url: INCENTIVE_SOURCES.solarStcCalculator },
    ];
    message = "New South Wales business battery candidate: from 1 September 2026, eligible grid-connected businesses may be able to receive an upfront discount in an installer’s quote for a new battery between 20 kWh and 30 MWh. The NSW page gives indicative discounts of about 20–30% for battery-only installations and about 30–40% when new or additional solar capacity is installed; actual discounts vary and must be confirmed in an eligible installer’s quote. The calculator has no verified battery-size, business-eligibility, installer, prior-claim, planning-approval or project evidence, so it cannot confirm eligibility, calculate a discount or deduct any value. The listed NSW scheme does not cover off-grid systems, residential buildings or data centres. Batteries below 20 kWh are outside the published size range; a separate federal pathway may apply if its rules are met. Farms should confirm the entity and site qualify as a business. Check the exact council and address for local support.";
    status = "conditional_nsw_business_battery_discount_quote_required";
  } else if (jurisdiction === "NSW" && residential) {
    source = INCENTIVE_SOURCES.nswHomeEnergySaver;
    officialSources = [
      { label: "NSW Home Energy Saver", url: source },
      { label: "Australian Government rebate directory", url: INCENTIVE_SOURCES.directory },
    ];
    message = "New South Wales residential candidate: the Home Energy Saver page lists zero-interest loans up to $15,000 for eligible owners and landlords, with loan applications open as reviewed on 4 November 2026; discount applications remain marked coming soon as of 4 November 2026. Eligibility includes property ownership, Australian citizenship or permanent residency, combined taxable household income up to $210,000 and finance-provider approval. The program also describes discounts up to $4,000, but its page said discount applications were coming soon on 19 October 2026; do not treat that discount as open without checking the latest notice. A loan is debt, not a grant. This calculator cannot confirm eligibility or deduct any amount. Check the exact council and address for local support.";
    status = "conditional_loan_up_to_15000_discount_not_confirmed_open";
  }

  if (jurisdiction === "NSW" && batteryRequested && (propertyType === "home" || propertyType === "business")) {
    officialSources.push({ label: "NSW Virtual Power Plant incentive", url: INCENTIVE_SOURCES.nswVppIncentive });
    message += " A separate NSW Virtual Power Plant (VPP) incentive may also be available to eligible households and small businesses with a grid-connected battery over 2 kWh and up to 50 kWh. The incentive depends on capacity made available to the grid up to 28 kWh, the participating VPP provider and its contract; ongoing export payments also depend on that offer. An eligible VPP provider and compatible retailer are required. Apartment-building batteries and off-grid systems are excluded. Confirm whether this property and battery qualify; this calculator has no battery, provider or contract evidence, estimates no VPP payment and deducts no value.";
  }

  return {
    jurisdiction,
    jurisdiction_name: jurisdictionNames[jurisdiction] || null,
    status,
    message,
    estimate: null,
    source_url: source,
    official_sources: officialSources,
    local_status: postcode ? "council_and_address_check_required" : "postcode_required",
  };
}

/**
 * Give customers current, postcode-specific official incentive paths.
 * This deliberately does not make an eligibility decision or alter calculator prices.
 */
export function buildIncentiveGuidance(input) {
  const postcode = /^\d{4}$/.test(String(input?.postcode ?? "")) ? String(input.postcode) : null;
  const jurisdiction = stateForPostcode(postcode);
  const batteryInterest = String(input?.battery_interest ?? "unsure");
  const propertyType = String(input?.property_type ?? "unknown");
  const batteryRequested = batteryInterest !== "no";
  const installDate = isRealIsoDate(input?.battery_install_date) ? input.battery_install_date : null;
  const commercialProperty = ["business", "farm"].includes(propertyType);

  return {
    reviewed_on: INCENTIVE_REVIEWED_ON,
    postcode,
    jurisdiction,
    jurisdiction_name: jurisdictionNames[jurisdiction] || null,
    property_type: propertyType,
    installation_date_for_battery_check: installDate,
    status: "official_eligibility_check_required",
    headline: commercialProperty ? "Check possible solar and mid-scale support" : batteryRequested ? "Check possible solar and battery support" : "Check possible solar support",
    solar_stcs: {
      title: "Federal solar certificate scheme",
      status: "may_apply",
      estimate: null,
      message: "Eligible solar PV systems may create small-scale technology certificates. The quantity depends on system type and capacity, postcode zone, installation year and prior claims. This calculator does not estimate a solar certificate quantity or subtract a certificate value from the installed-price benchmark.",
      source_url: INCENTIVE_SOURCES.solarStcCalculator,
    },
    // CER's capacity boundary includes related PV systems and power stations;
    // see the official mid-scale eligibility source linked in this guidance.
    mid_scale_solar: commercialProperty ? {
      title: "Mid-scale solar for businesses and farms",
      status: "check_project_capacity_and_transition_rules",
      estimate: null,
      message: "If the combined capacity of the solar PV system and related solar installations or power stations is more than 100 kW and up to 1 MW, and the new system is installed on or after 1 October 2026, it may be considered under the expanded Small-scale Renewable Energy Scheme, subject to the applicable SRES requirements. Eligible projects may choose STCs or Renewable Electricity Guarantee of Origin (REGO) certificates; choosing STCs for the mid-scale system means REGO certificates cannot be created for that deeming period. The Clean Energy Regulator currently expects STC applications to open in mid to late November 2026. Approved components, installation standards, project boundaries, prior claims and transition details must be checked with the regulator. This calculator has no project-capacity or eligibility inputs and gives no certificate or dollar estimate.",
      source_url: INCENTIVE_SOURCES.midScaleSolar,
    } : null,
    battery_program: batteryRequested ? {
      title: "Cheaper Home Batteries Program",
      status: "check_if_battery_is_relevant",
      estimate: null,
      message: "The Australian Government's Cheaper Home Batteries Program supports eligible households and small businesses through small-scale technology certificates (STCs). The certificate count depends on usable capacity and installation date, and tapers above 14 kWh; certificates can be claimed only for the first 50 kWh of usable capacity. A new eligible battery, product, installer, site and prior-claim checks apply. This is not a flat percentage or customer-specific dollar estimate. The potential STC count shown separately is not confirmed eligibility or a cash value; this calculator applies no battery certificate value to any price.",
      source_url: INCENTIVE_SOURCES.batteryProgram,
    } : null,
    state_and_local: {
      title: "State, territory and local support",
      ...stateSupport(postcode, propertyType, batteryRequested),
    },
    pricing: {
      incentive_value_deducted_aud: null,
      solar_certificate_discount_applied: false,
      battery_program_discount_applied: false,
      state_or_local_incentive_applied: false,
    },
  };
}
