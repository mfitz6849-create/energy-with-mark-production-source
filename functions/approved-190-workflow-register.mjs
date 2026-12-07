// The 190 approved v2.33 workflow specifications; this source index does
// not certify software readiness, genuine customer use or operation.
export const WORKFLOW_AUDIT_VERSION="2.33";
export const APPROVED_WORKFLOWS=Object.freeze([
 {
  "id": "1.1",
  "section": 1,
  "title": "Visitor enters the sales funnel",
  "requirement": "A visitor arrives at the Energy With Mark website through search, social media, advertising, referrals or a direct link. The website clearly presents the benefits of solar and batteries, explains your independent advisory role and makes the free 60-second savings c",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "1.2",
  "section": 1,
  "title": "Customer completes the 60-second calculator",
  "requirement": "The visitor provides the property type, postcode, approximate electricity bill amount, billing frequency, rough daytime/evening electricity use and whether the property already has solar. No technical knowledge or personal contact details are required.",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "1.3",
  "section": 1,
  "title": "System calculates preliminary solar estimates",
  "requirement": "The system estimates electricity consumption, likely solar generation and self-consumption, an appropriate starting solar system size, potential electricity bill savings and an indicative installed price. Calculations use location and property-relevant assumptions,",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "1.4",
  "section": 1,
  "title": "Customer immediately receives three financial answers",
  "requirement": "The results prominently display estimated annual electricity bill savings, an indicative solar system size and an estimated fully installed price range. The result explains that these figures are preliminary, what influences them and what further information could ",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "1.5",
  "section": 1,
  "title": "Optional battery comparison",
  "requirement": "Below the solar results, the customer can choose to investigate a battery. Where sufficient information is available, the calculator explains additional battery capacity, cost and financial savings relative to solar alone. Where information is insufficient, it expl",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "1.6",
  "section": 1,
  "title": "Customer chooses the next step",
  "requirement": "The customer can proceed directly to the detailed financial calculator, request a free personal energy assessment by supplying an electricity bill, or contact you. They are not required to provide contact details to see their estimates. The information already ente",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "1.7",
  "section": 1,
  "title": "System records customer activity appropriately",
  "requirement": "The system measures calculator starts, completions and subsequent customer actions for website-performance analysis. Anonymous calculator use does not automatically create a named lead or authorise marketing. A CRM record is created or updated when the customer vol",
  "area": "Public website and 60-second check",
  "entry": "/"
 },
 {
  "id": "2.1",
  "section": 2,
  "title": "Enter the deeper calculator without starting over",
  "requirement": "The customer can open the full calculator directly from the website or from a completed 60-second result. Where they elect to continue, relevant postcode, property type, bill, daytime-use and existing-solar inputs are carried forward, with opportunity to correct th",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.2",
  "section": 2,
  "title": "Gather more relevant energy and property information",
  "requirement": "Ask for enough extra information to improve the model: bill amount and actual billing period, billed kWh if known, daily supply and usage prices or tariff type, feed-in credits, time-of-use or controlled load when applicable, usage pattern, existing solar/battery, ",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.3",
  "section": 2,
  "title": "Build and validate the current electricity-cost baseline",
  "requirement": "Estimate current annual energy consumption and total electricity expense from available inputs, correctly retaining daily supply charges, peak/off-peak/demand components and existing export revenue where applicable. Reconcile to stated bills where practical. If con",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.4",
  "section": 2,
  "title": "Create relevant alternatives",
  "requirement": "Automatically compare current/no-change, two sensible solar-only capacities when justified, and an optional solar-plus-battery alternative against a clearly identified solar-only base. For existing solar, compare realistic upgrades/battery options instead of treati",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.5",
  "section": 2,
  "title": "Estimate solar and battery system performance and installed cost",
  "requirement": "Use a transparent common PV/storage energy model shared with the 60-second check, including local solar resource, seasonality, plausible time-matched energy use, roof/orientation/shade assumptions, network exports and inverter constraints. Model usable battery capa",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.6",
  "section": 2,
  "title": "Identify possible government incentives accurately",
  "requirement": "Using postcode, property category, proposed technology and date, identify relevant federal, state and appropriate local rebates, certificate discounts, grants and financing opportunities, then estimate amounts where supported. Never double-count certificate/STC ben",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.7",
  "section": 2,
  "title": "Immediately present the customer's four key answers",
  "requirement": "At the top of the result show easy-to-compare estimated annual electricity bill savings (and per-bill equivalent where useful), likely solar size, indicative installed purchase price and possible government incentives. Then show the estimated remaining annual bill,",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.8",
  "section": 2,
  "title": "Show a meaningful investment comparison",
  "requirement": "Give a clear table/charts for relevant scenarios with installed and net cost, future annual electricity bill, yearly saving, estimated payback and 10-year net financial outcome. Explain solar-plus-battery incremental capex and incremental savings versus the same so",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.9",
  "section": 2,
  "title": "Educate and explain the results in plain language",
  "requirement": "Explain why each size was examined, how solar self-consumption and grid exports affect savings, why a battery may or may not pay for itself, and what government rebates actually mean. Identify where actual bills, interval data, site photos or electrical inspection ",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.10",
  "section": 2,
  "title": "Generate the customer's professional PDF report",
  "requirement": "Provide a downloadable, properly branded approximately 5–7 page PDF (shorter if warranted), distinct from a browser printout: headline answers, customer's current electricity position, the scenario comparison, non-double-counted rebates/grants, year-by-year/10-year",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.11",
  "section": 2,
  "title": "Offer seamless voluntary progression to a free personalised assessment",
  "requirement": "After reading or downloading, the customer can Get my free personal energy assessment, share an electricity bill now or later, or request a conversation. If they opt in, securely carry calculator answers, scenarios, incentives and uncertainty to the assessment-inta",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "2.12",
  "section": 2,
  "title": "Record analytical events, quality checks and resilience",
  "requirement": "Measure starts, completion, PDF download, opt-in to assessment and errors using privacy-appropriate anonymous counts until consented identification. Version inputs, engine and incentive/pricing sources; verify representative household, regional, existing-PV, busine",
  "area": "Deeper energy calculator",
  "entry": "/calculator/"
 },
 {
  "id": "3.1",
  "section": 3,
  "title": "Customer requests the free personal assessment",
  "requirement": "Customers can request an assessment directly from the website, from the 60-second check, from the detailed calculator, by replying to an Energy With Mark message, or via an existing lead/appointment. Explain what additional value it delivers beyond a generic calcul",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.2",
  "section": 3,
  "title": "Minimal identity, property and service-consent capture",
  "requirement": "Collect the customer's name, a usable reply method, contact details, property/site identity, and consent to receive communications related to their requested assessment. Record contact preference; separate optional marketing permission from the assessment request. ",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.3",
  "section": 3,
  "title": "Simple electricity bill and photo submission, including later delivery",
  "requirement": "Provide uncomplicated secure upload of all electricity bill pages as PDF or mobile photos, supporting several files and staggered messages, or allow the customer to supply a bill later by replying to email or texting pictures where genuine MMS/RCS/photo receiving i",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.4",
  "section": 3,
  "title": "Immediate acknowledgement and progress transparency",
  "requirement": "Once an assessment request is genuinely recorded, automatically acknowledge it with the next step: bill received and processing, bill still needed, missing pages, or identity/technical issue. Use human, helpful wording without claiming Mark has personally checked t",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.5",
  "section": 3,
  "title": "CRM intake and complete provenance",
  "requirement": "Create or update one canonical Customer → Property/Site → Opportunity → Assessment request; retain calculator source, customer goals, contact permissions, bill receipts, date/version, correspondence history and file identities. Existing leads arriving from partners",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.6",
  "section": 3,
  "title": "Backend AI extracts and checks the bill",
  "requirement": "Preserve the existing business-system automated bill-processing backend. It extracts retailer, billing period, kWh, fixed/variable/TOU/controlled-load/demand tariffs, feed-in payments, solar export, applicable tax/fees, known equipment and relevant usage history. C",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.7",
  "section": 3,
  "title": "Handle incomplete or uncertain evidence intelligently",
  "requirement": "The AI identifies which genuinely missing facts would materially affect estimates or proposal choices. Where responsibly possible, continue with clearly qualified ranges/assumptions while requesting missing details; do not block a free assessment for optional site ",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.8",
  "section": 3,
  "title": "Backend AI produces a structured assessment brief for ChatGPT",
  "requirement": "The backend produces a comprehensive evidence-and-instruction brief, NOT the finished customer assessment. It includes canonical customer/site ID, customer objective, verified bill facts, assumptions and confidence, tariff/baseline calculations, existing solar/batt",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.9",
  "section": 3,
  "title": "ChatGPT creates the finished personal assessment and returns it to the system",
  "requirement": "The assessment brief goes to ChatGPT, which performs the professional synthesis and authors a polished, visually clear, customer-ready Energy With Mark assessment PDF, then returns the finished report, figures and structured source/assumption manifest to the correc",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.10",
  "section": 3,
  "title": "Finished assessment answers the customer's decision questions",
  "requirement": "The ChatGPT-authored report clearly explains the customer's present electricity use and costs and answers how much could I save, what size system makes sense, how much would it cost and what government rebates/grants might apply. Compare no change, sensible solar o",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.11",
  "section": 3,
  "title": "Explain exactly what evidence is needed before a Class A proposal",
  "requirement": "The backend assessment brief and finished customer PDF both contain a personalised “What we need to prepare your formal proposal” section. Mark already-verified evidence as received, request only useful missing items (typically 2–4 top priorities), explain why each",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.12",
  "section": 3,
  "title": "Mark reviews and can change the complete finished document",
  "requirement": "The system presents the actual finished ChatGPT assessment PDF, its customer-visible recommendation and figures, source brief/evidence, scheme/pricing assumptions and intended covering email in one simple owner review workspace. Mark can approve, edit/request revis",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.13",
  "section": 3,
  "title": "One approval authorises automatic assessment email delivery",
  "requirement": "On a single approval of the final assessment and exact personalised cover email together (SF-D05), the system queues delivery after a suitable natural delay consistent with customer expectations/operating hours. It sends only that recipient, message and PDF version",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "3.14",
  "section": 3,
  "title": "Monitor quality, customer trust and exceptions end to end",
  "requirement": "The business system monitors request → bill received → extracted/verified → brief ready → ChatGPT returned report → owner-reviewed → authorised delivery → provider-reconciled → follow-up ready. Keep source history, document hashes, consent, exceptions, queue age an",
  "area": "Free energy assessment",
  "entry": "/crm/"
 },
 {
  "id": "4.1",
  "section": 4,
  "title": "Verified assessment delivery starts the next customer journey",
  "requirement": "Only after the provider confirms sending the exact Mark-approved report and cover email, the system moves the customer to Assessment sent — review invitation/follow-up ready with its source document and actual sent time. The CRM records the report version, customer",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.2",
  "section": 4,
  "title": "Customer is invited to discuss their results; assessment and proposal carry no purchase obligation (INDIVIDUAL WORKFLOW AMENDMENT APPROVED 23 OCTOBER 2026)",
  "requirement": "Owner-requested amendment, explicitly restated and approved: In the personalised covering email accompanying the approved Energy Assessment, and consistently in the customer assessment itself:",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.3",
  "section": 4,
  "title": "AI prepares and manages an appropriate assessment follow-up",
  "requirement": "The system prepares a personalised, contextual follow-up if the customer has not responded and there is a genuine reason to contact them, taking account of the promised contact date, current stage, service permission, contact preference and previous communications.",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.4",
  "section": 4,
  "title": "Incoming customer email and messages are recognised and linked",
  "requirement": "The system monitors authorised business Gmail and supported business texting channels for replies about the assessment, including questions, requests for corrections, information uploads, requests to speak, acceptance of a proposal-discussion invitation or an expli",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.5",
  "section": 4,
  "title": "Customer chooses a phone consultation or an email discussion",
  "requirement": "Encourage a personal review call as the normal helpful next step, but let the customer genuinely prefer an email/message exchange. Neither channel is an artificial prerequisite for a formal proposal; an explicit, meaningful exchange is sufficient when key requireme",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.6",
  "section": 4,
  "title": "AI offers and coordinates confirmed review appointments",
  "requirement": "When the customer wants to speak, AI checks genuine Google Calendar availability and existing commitments, offers normal weekday business hours first, and negotiates reasonable alternatives only when needed. Appointment date/time and customer/owner time zone are ex",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.7",
  "section": 4,
  "title": "AI prepares Mark's personalised call or correspondence brief",
  "requirement": "Before a confirmed review call, or when an email discussion is active, AI assembles a concise, ready-to-use brief: the customer's actual bill and goals, estimated annual savings and post-solar bills, relevant system sizes, installed cost bands, payback, ten-year re",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.8",
  "section": 4,
  "title": "The customer receives a genuine explanation and comparative advice",
  "requirement": "Mark discusses the assessment and answers questions. For email-preferring customers, AI can prepare helpful, case-specific responses and authorised factual clarifications, with escalation to Mark for material claims, unresolved eligibility, equipment compatibility ",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.9",
  "section": 4,
  "title": "System requests and reconciles only the remaining proposal evidence",
  "requirement": "Refer to the assessment's approved “What we need to prepare your formal proposal” section. AI asks for only relevant missing items (for example safe front-view photos of meter box/switchboard, ground-level roof views, existing inverter label, possible battery locat",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.10",
  "section": 4,
  "title": "Customer's budget, timing, funding and decision considerations are established",
  "requirement": "AI/Mark asks proportionately about the customer's preferred system direction, target budget or price comfort, outright purchase versus finance interest, decision-makers, time horizon, backup and future equipment priorities, and meaningful concerns. Where appropriat",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.11",
  "section": 4,
  "title": "Discussion or written exchange becomes a structured, evidence-backed decision",
  "requirement": "Record the real customer outcome after the phone conversation or a substantive written exchange: customer goal, preferred option/size/battery scope, cost expectations, constraints, concerns, future loads, missing documents, chosen next step, any preferred contact t",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.12",
  "section": 4,
  "title": "Proposal-readiness gate verifies customer authority and technical information",
  "requirement": "Before the formal Class A OpenSolar proposal is created, the system checks one exact current Customer → Property → Opportunity → approved assessment, verified bill/usage source, actual customer-confirmed direction (from call or email), enough design/equipment/roof/",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.13",
  "section": 4,
  "title": "AI hands an accurate preparation package to Mark's Class A proposal workflow",
  "requirement": "Once customer direction and appropriate proposal evidence are confirmed, the system assembles the complete, source-linked OpenSolar input brief: actual usage and tariff, selected solar/battery direction, install location, existing equipment and compatibility, pictu",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.14",
  "section": 4,
  "title": "Customer waits, declines or requests a different solution",
  "requirement": "When a customer wants more time, requests different equipment, needs funds, cannot supply an item, says not now, declines or decides to do nothing, the system respects that outcome. It records any explicitly agreed future reminder/trigger, preserves the assessment ",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "4.15",
  "section": 4,
  "title": "Every follow-up and conversion is reconciled and monitored",
  "requirement": "The system keeps a single customer timeline of provider-confirmed assessment sending, service-related follow-ups, genuine customer replies, any reviewed SMS/photo evidence, meeting request versus confirmed booking, completed call or meaningful written discussion, r",
  "area": "Customer follow-up and consultation",
  "entry": "/crm/communications/"
 },
 {
  "id": "5.1",
  "section": 5,
  "title": "Confirm customer authority and proposal readiness",
  "requirement": "The workflow starts only when a documented phone discussion or meaningful email/message exchange confirms the customer's request for a formal proposal or agreed design direction. AI checks the approved assessment's identity and current version, the recorded custome",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.2",
  "section": 5,
  "title": "Carry the complete customer and assessment record forward",
  "requirement": "The system creates/reuses the one current Customer → Property → Opportunity → Assessment → Proposal chain, bringing through actual bill figures, earlier calculator results as secondary context, customer's goals, recommended options, budget/finance and timing, previ",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.3",
  "section": 5,
  "title": "Complete and reconcile the proposal-evidence checklist",
  "requirement": "AI uses the evidence checklist approved in Section 3 and gathered in Section 4 (relevant meter box/switchboard photographs, ground-level roof photographs, inverter/nameplate, battery-location views, bills and special equipment). Each item is marked verified, receiv",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.4",
  "section": 5,
  "title": "Prepare technically suitable, customer-specific equipment and design alternatives",
  "requirement": "Owner boundary: Mark is not the technical designer. AI must rely on verified specs/OpenSolar design tools and escalate professional design/compliance judgments to suitably qualified specialists, not to Mark. AI prepares one recommended design pathway and, where hel",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.5",
  "section": 5,
  "title": "AI prepares a structured OpenSolar-ready project package",
  "requirement": "Using the approved assessment, verified site evidence and proposed technical direction, AI builds a complete proposal preparation sheet: OpenSolar customer/site data, electricity rates/load assumptions, geometry/roof evidence, recommended panels, inverter and batte",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.6",
  "section": 5,
  "title": "ChatGPT Work prepares the actual OpenSolar project through permitted browser use; Mark is not a designer",
  "requirement": "Approved owner constraints (23 Oct 2026): (a) Class A does not provide an authorised/funded OpenSolar API arrangement, (b) $0 additional spend is non-negotiable, (c) Mark assumes no technical training or experience in electrical system design, panel layouts, invert",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.7",
  "section": 5,
  "title": "Calculate and validate actual proposal economics",
  "requirement": "AI and the proposal model calculate year-one production, likely self-consumption/export, remaining electricity costs, annual bill saving, optional battery's incremental benefit, payback and appropriately qualified ten-year cashflows using design-aligned parameters ",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.8",
  "section": 5,
  "title": "Present appropriate finance and price choices where relevant",
  "requirement": "For customers concerned about affordability or timing, AI can prepare accurate purchase/finance scenarios, deposit or repayment explanations and eligible incentives using current provider terms when authorised. Never invent lender approvals, guaranteed government e",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.9",
  "section": 5,
  "title": "Mark reviews commercial and customer suitability; ChatGPT and qualified experts handle technical design (REVISED TO REFLECT CONFIRMED OWNER KNOWLEDGE BOUNDARY)",
  "requirement": "ChatGPT presents the saved actual OpenSolar proposal, practical customer outcomes, estimated bills and savings, the proposed system explained in plain English, installed price/finance assumptions and meaningful unresolved risks. Mark is not expected to be technical",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.10",
  "section": 5,
  "title": "Verify the formal proposal PDF, OpenSolar link, pricing and branding",
  "requirement": "Before release the system retrieves or confirms the exact current OpenSolar-produced formal proposal, its PDF, live recipient-appropriate link, product schedule, valid current installed price, warranties/exclusions, finance terms where any, rebate treatment, assump",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.11",
  "section": 5,
  "title": "Mark finalises the proposal and authorises delivery",
  "requirement": "One review view shows the exact final Class A-branded OpenSolar proposal PDF, proposal link and personalised covering email. Mark may request revisions in plain English, hold for expert verification, or mark the already technically and commercially validated propos",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.12",
  "section": 5,
  "title": "System delivers the approved Class A proposal professionally",
  "requirement": "After authorisation the system sends the exact proposal PDF and usable OpenSolar link, with a personal cover email explaining the recommended option, headline system/cost/value, key assumptions and the customer choice. It says clearly: receiving the proposal does n",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.13",
  "section": 5,
  "title": "The customer can compare, question, request changes or decline",
  "requirement": "Customers can reply directly to the proposal email, arrange a call, ask for alternative equipment/pricing/financing, provide additional evidence, say they need time or decline. Incoming replies are linked to the correct proposal version and case; AI prepares a mean",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.14",
  "section": 5,
  "title": "System manages personalised proposal follow-ups",
  "requirement": "After a source-verified send, a contextual and proportionate follow-up plan is created based on customer timing, stated concerns, prior communications, preferred channel and proposal validity. AI may send routine authorised service follow-ups; genuinely technical, ",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.15",
  "section": 5,
  "title": "Track proposal status separately from customer acceptance",
  "requirement": "The CRM shows one exact proposal lifecycle: preparing → awaiting Mark review → ready/authorised → sent/provider-confirmed → customer reviewing/questions/revision requested → accepted / declined / deferred / expired. Record the actual OpenSolar proposal identity, ve",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "5.16",
  "section": 5,
  "title": "Monitor failures and verify the end-to-end OpenSolar workflow",
  "requirement": "The system detects missing technical information, unsuitable equipment, mismatched source data, invalid/unverified incentive values, unsupported OpenSolar write capability, failed PDF/link retrieval, stale prices, bounced/uncertain customer emails, duplicate projec",
  "area": "OpenSolar preparation",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.1",
  "section": 6,
  "title": "Customer reviews the actual formal proposal without being obliged to buy",
  "requirement": "The customer receives the approved Class A-branded OpenSolar proposal link and PDF under Section 5. It plainly shows the relevant system/design, specified equipment, scope, price, disclosed rebates/financial estimates, exclusions, validity, proposed timing and rele",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.2",
  "section": 6,
  "title": "Customer selects their preferred option and formally accepts",
  "requirement": "If they wish to proceed, customers follow the actually supported Class A/OpenSolar acceptance mechanism. Prefer OpenSolar's configured online proposal checkout/signature flow when genuinely enabled and correctly bound to the exact approved option, contract and paym",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.3",
  "section": 6,
  "title": "System independently verifies real proposal acceptance",
  "requirement": "Use an actual OpenSolar accepted/signed transaction, downloadable signed record, verified confirmation from Class A, or an approved signed-document evidence path to establish the exact customer, site, opportunity, selected OpenSolar proposal version and system/pric",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.4",
  "section": 6,
  "title": "CRM converts the genuinely accepted proposal into one confirmed project",
  "requirement": "Once acceptance is validated, mark the exact opportunity accepted, stop sales and proposal follow-ups, freeze the accepted proposal/PDF/agreement link or hash, and create or update a single canonical project record. Preserve previous assessment, revisions, equipmen",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.5",
  "section": 6,
  "title": "Customer receives a clear acceptance acknowledgement",
  "requirement": "Send one accurate, professional, authorised acknowledgement confirming that the signed agreement/acceptance has been received and is being passed to Class A Energy Solutions. Tell the customer who handles installation, next contact, any remaining checks and where i",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.6",
  "section": 6,
  "title": "AI prepares a supplementary Class A installer evidence pack and a single MANUAL Google Drive filing task (OWNER AMENDMENT — INDIVIDUALLY APPROVED 23 OCTOBER 2026)",
  "requirement": "Class A Energy Solutions owns the OpenSolar account and already has access to the actual proposal, customer contact/project details, accepted equipment and online acceptance status. Do not duplicate these into a second installer handover pack or require Mark to man",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.7",
  "section": 6,
  "title": "Supplementary handover is a MANUAL Drive filing, not an automatic duplicate OpenSolar transfer (CONSEQUENTIAL AMENDMENT APPROVED WITH WORKFLOW 6.6, 23 OCTOBER 2026)",
  "requirement": "Class A already has the accepted proposal, customer/project and equipment information in its own OpenSolar account; do not reconstruct and send a duplicate electronic acceptance package by default. When 6.6 generates the owner filing task, Mark manually files the c",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.8",
  "section": 6,
  "title": "Responsibility passes to Class A, with Mark retaining customer visibility",
  "requirement": "After the genuine OpenSolar proposal acceptance is verified and Class A can access its own accepted proposal records, Class A owns installer coordination, site survey/final technical confirmation, permitting/network applications as applicable, procurement, contract",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.9",
  "section": 6,
  "title": "All customer payments are made directly to Class A or its authorised checkout provider",
  "requirement": "Any deposit, progress invoice, finance settlement and final installation payment must be managed by Class A via their genuine OpenSolar/authorised invoicing or payment method. The Energy With Mark system must never collect, hold, redirect or receive the installatio",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.10",
  "section": 6,
  "title": "Payment and finance status are tracked from authoritative evidence only",
  "requirement": "Show deposit due/received, invoice and final-payment milestones only after verification against real Class A/OpenSolar/provider records or properly authenticated Class A correspondence. The absence of a verified status is unknown, not unpaid or paid. Finance applic",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.11",
  "section": 6,
  "title": "Handle post-acceptance changes, technical findings and contract variations correctly",
  "requirement": "If a roof, electrical, equipment, network, subsidy or pricing issue arises after acceptance, send it to Class A/qualified installer for professional determination, inform Mark and ensure any material variation to scope, selected equipment, cost, finance or contract",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.12",
  "section": 6,
  "title": "Monitor installation progression without taking over Class A's operational duties",
  "requirement": "Where Class A shares trustworthy milestones, link them to the exact accepted project: site inspection, required approvals, scheduling, install, commissioning, documentation and final handover. Confirmations, dates and completion must originate from Class A/installe",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.13",
  "section": 6,
  "title": "Customer cancellations, disputes and non-completion are handled safely",
  "requirement": "If a customer questions acceptance, wishes to cancel, changes their mind, reports an installation issue or raises a complaint, pause inappropriate automation, preserve the communications and send the contractual issue to Class A or an appropriately authorised decis",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.14",
  "section": 6,
  "title": "Track Mark's commission only after verified final payment",
  "requirement": "Create a commission-tracking record linked to the accepted project, the agreed Class A commission terms and the correct customer identity. Show projected/conditional commission separately from earned/confirmed due and actually paid to Mark. Mark's commission become",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "6.15",
  "section": 6,
  "title": "Verified project handover and exception monitoring",
  "requirement": "Monitor agreement validity, ambiguous acceptances, duplicate accepted projects, incorrect signed versions, provider connectivity, unfiled supplementary Drive evidence, unverified Class A access or acknowledgement where required, missing technical evidence, uncertai",
  "area": "Proposal acceptance and Class A handover",
  "entry": "/crm/proposals/"
 },
 {
  "id": "7.1",
  "section": 7,
  "title": "Class A supplementary handover completion triggers the installation-date workflow",
  "requirement": "When the exact Section 6 manual Google Drive filing task is marked complete, with a customer folder link saved by Mark, the business system links the canonical customer, property, opportunity, accepted OpenSolar proposal and project record, and generates the next d",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.2",
  "section": 7,
  "title": "Today creates one task for Mark to enter the expected installation date",
  "requirement": "Today displays “Confirm expected installation date — [customer / property]” with all relevant existing information and one prominent date field. Mark enters the best expected date received from Class A/customer, optionally notes source and confidence, or chooses “N",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.3",
  "section": 7,
  "title": "System tracks the expected date and any changes",
  "requirement": "While awaiting installation, the system retains the current expected date separately from actual completion; flags genuine missing-date exceptions and allows Mark to revise the estimate if Class A postpones, advances or cancels the appointment. Updates replace prio",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.4",
  "section": 7,
  "title": "After the expected installation date passes, Today creates a completion-confirmation task",
  "requirement": "On the next eligible owner workday after the latest expected installation date (date-specific Australia/Melbourne calendar, normal weekday Today schedule), automatically create one high-relevance task “Confirm installation & payment request — [customer / property]”",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.5",
  "section": 7,
  "title": "Mark manually confirms the actual installation outcome and essential details",
  "requirement": "The task asks for one outcome: (A) installed and completed, (B) installation occurred but issues / commissioning / handover unresolved, (C) rescheduled / not installed, (D) uncertain / need to check. For (A), Mark enters or confirms actual installation date, option",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.6",
  "section": 7,
  "title": "Mark acknowledges whether the final payment request was issued through OpenSolar",
  "requirement": "In the same Today completion task, a separate explicit field asks: “Has Class A issued the customer's final payment request through OpenSolar?” with options Yes / No / Unsure / Not applicable, optional date, link/reference or brief note. Mark confirms what he knows",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.7",
  "section": 7,
  "title": "Correctly activate AI aftercare on genuine installation confirmation",
  "requirement": "After Mark confirms actual completion, create a single installation_confirmed project event and enter the aftercare stage. If serious unresolved installation/safety issues remain, prioritise the issue-management pathway before satisfaction or review requests. AI ma",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.8",
  "section": 7,
  "title": "AI sends a timely, personalised post-installation check-in",
  "requirement": "At a sensible time following the owner-confirmed actual installation (proposed default within 3–7 days, subject to customer preference and verified installation date), AI prepares and, where authorised/provider-enabled, sends a warm check-in about the installation ",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.9",
  "section": 7,
  "title": "AI conducts a meaningful early experience and education follow-up",
  "requirement": "Proposed default about 30 days after actual completion, adjusted if commissioning delays, tariff/export metering changes, monitoring availability or customer requests require a different time. Offer plain-language help understanding the first electricity bill, basi",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.10",
  "section": 7,
  "title": "AI handles customer questions, installation issues and warranty referrals",
  "requirement": "Recognise actual email/SMS/service responses and correctly match them to customer and accepted project. AI can provide safe explanatory information, prepare a concise Class A referral or owner exception where customer service/technical action is needed, keep owner ",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.11",
  "section": 7,
  "title": "AI requests honest customer reviews at the appropriate time",
  "requirement": "When genuine satisfaction and a completed installation are supported, and no unresolved serious complaint or applicable contact restriction remains, AI can send a short, personalised invitation for an honest public review at the verified Energy With Mark review des",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.12",
  "section": 7,
  "title": "AI seeks introductions and referrals without pressuring customers",
  "requirement": "After suitable customer satisfaction/relationship signals, AI may invite the customer to introduce others who want free solar/battery advice. Provide an easy opt-in referral method; ask the customer to share the Energy With Mark link themselves or have a genuinely ",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.13",
  "section": 7,
  "title": "AI maintains appropriate longer-term customer care",
  "requirement": "Use a modest, relevant ongoing care programme (proposed check-ins at around 6 and 12 months only when justified/authorised) for system-use questions, annual bill review, changed load/EV or battery interest, valid warranty reminders or property expansion. Avoid gene",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.14",
  "section": 7,
  "title": "Class A payment and Mark commission tracking remain independent",
  "requirement": "Do not conflate 7.6 payment request issued with deposit paid, final payment received, installer liability or commission paid. Only independently confirmed Class A final-payment evidence makes the relevant commission eligible under the agreed commercial terms. Track",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "7.15",
  "section": 7,
  "title": "Today, resilience and proof of real aftercare operation",
  "requirement": "Today displays at most one actionable owner task per immediate installation checkpoint (expected date; then actual completion and payment-request question) with one-click opening of the project, prefilled verified information and simple statuses. Use durable dated ",
  "area": "Installation and aftercare",
  "entry": "/crm/"
 },
 {
  "id": "8.1",
  "section": 8,
  "title": "AI selects relevant markets and customer groups across Australia",
  "requirement": "AI regularly assesses realistic business opportunities across Australian states and territories: homes, existing-solar owners, businesses, industrial sites, rural/farm enterprises, sporting and community organisations and appropriate referral partners. It prioritis",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.2",
  "section": 8,
  "title": "AI researches and qualifies potential prospects",
  "requirement": "AI uses permitted public/business information and any correctly authorised records to identify and research genuinely relevant organisations or prospects, their location, sector, public energy-relevant circumstances, likely appropriate decision-maker and potential ",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.3",
  "section": 8,
  "title": "Every source reconciles with a single CRM relationship",
  "requirement": "Newly discovered prospects, Energet appointments, Class A introductions, website submissions, partner referrals and previous customers are deduplicated against existing Customer → Property → Opportunity records. AI records the source and relationship/permission con",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.4",
  "section": 8,
  "title": "AI checks permission and relevance before any outbound contact",
  "requirement": "Before each promotional email or message, the system checks the relevant Australian legal basis, consent evidence, work-role relevance where relevant, sender identity, unsubscribe mechanism, global suppression, channel terms, contact history and provider capabiliti",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.5",
  "section": 8,
  "title": "AI creates genuinely personalised first-contact messages",
  "requirement": "For each eligible prospect/partner, AI writes a short, natural, professional message explaining who Mark is, the relevant reason for contact and why a free, no-obligation Energy With Mark consultation or energy assessment might be worthwhile. It explains installati",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.6",
  "section": 8,
  "title": "Permitted campaigns run under standing authority without routine owner approvals",
  "requirement": "Within previously authorised boundaries, AI organises and executes measured, reputationally responsible outreach using a confirmed business sender, actual provider-safe limits, global idempotency, consent/suppression and working unsubscribe paths. You do not repeat",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.7",
  "section": 8,
  "title": "Outbound reply and enquiry handling advances interested customers",
  "requirement": "AI recognises actual replies and requested call times, classifies interest/questions/declines/opt-outs, composes appropriate safe follow-up service messages, updates the exact CRM record and offers the next useful action. Interested customers are guided directly in",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.8",
  "section": 8,
  "title": "AI considers the entire existing lead and customer history for reconnection",
  "requirement": "A durable system-wide sweep considers all prior enquiries, dormant prospects, lost opportunities, completed jobs and previous customers, including old records not recently updated. It decides which might legitimately benefit from a fresh conversation while retainin",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.9",
  "section": 8,
  "title": "Warm-lead re-engagement is contextual, not a fixed spam sequence",
  "requirement": "Approved S2-D03 resolution through owner approval of workflow 8.9: One genuinely useful, personalised initial reconnection only when lawful and relevant. AI may send up to two additional restrained unanswered follow-ups per relationship-specific re-engagement episo",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.10",
  "section": 8,
  "title": "Partnerships, associations and referral relationships are actively developed",
  "requirement": "AI identifies suitable clubs, associations, community groups, suppliers and professional partners throughout Australia. It prepares offers of useful free energy education, member assessments or appropriate introductions, and approaches them only through genuinely i",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.11",
  "section": 8,
  "title": "Partner-supplied leads and booked Energet/Class A appointments are absorbed correctly",
  "requirement": "Authorised Energet or Class A appointment/lead emails and other genuine partner records are recognised, deduplicated and converted into the canonical CRM and calendar journey. AI prepares your customer briefing, confirms what is already genuinely booked and records",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.12",
  "section": 8,
  "title": "AI chooses only genuinely permitted, useful acquisition channels",
  "requirement": "The engine evaluates authorised professional email, invited partner enquiries, reputable public community/industry participation, properly permitted social activity, referrals and inbound search. It only operates external accounts through connected capabilities and",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.13",
  "section": 8,
  "title": "Owner calls are exceptional, well-prepared and commercially worthwhile",
  "requirement": "AI may create a Today call task only for an appropriately prioritised, genuinely relevant lead who has already been approached through an eligible non-call route or has initiated contact. It prepares a concise brief, last communication, reasons for interest and sug",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.14",
  "section": 8,
  "title": "Organic search discovery feeds the same conversion journeys",
  "requirement": "AI researches useful nationwide and location-relevant search questions, industry/local service needs, reputable directory/partner references and opportunities for helpful website pages. All pages clearly disclose Energy With Mark's real Australia-wide service scope",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.15",
  "section": 8,
  "title": "Every campaign has a clear, working next step and attribution",
  "requirement": "Before release, AI checks that reply addresses, CTAs, intake forms, PDF calculators and consultation booking work and preserve source campaign attribution without forcing duplicate forms. Each genuine reply, appointment, bill submission, assessment, qualified oppor",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.16",
  "section": 8,
  "title": "Growth dashboard shows actual activity and business results",
  "requirement": "Your Today or Growth overview clearly reports eligible prospects researched, authorised messages genuinely sent, bounced/blocked/unsubscribed messages, real replies, consultations booked, bill-based assessment requests, proposals, customers won and commission/reven",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.17",
  "section": 8,
  "title": "AI improves campaigns safely based on real outcomes",
  "requirement": "AI compares message usefulness, customer-response quality, actual assessments and sales progress to refine audience selection, wording, calls to action and channels. It slows or pauses poor-performing or high-bounce contact flows and investigates failures; it does ",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "8.18",
  "section": 8,
  "title": "The complete acquisition system is verified in production",
  "requirement": "Work must inspect existing research/CRM/GitHub, actual business sender, live websites and each external integration, then make the real end-to-end customer generation process active. Ready = safe channels, current targets, permission/opt-out enforcement and connect",
  "area": "Customer acquisition",
  "entry": "/crm/acquisition/"
 },
 {
  "id": "9.1",
  "section": 9,
  "title": "AI plans a balanced nationwide content programme",
  "requirement": "AI proposes a genuinely useful content strategy across residential homes, existing solar/battery owners, small/medium businesses, commercial and industrial sites, regional/farm properties and sports/community clubs. Use a balanced education/value/real-example/offer",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.2",
  "section": 9,
  "title": "AI maintains the editorial calendar and posting cadence",
  "requirement": "Develop and maintain a single versioned channel-specific calendar with post IDs, platform/account, proposed publish dates and time zone (Australia/Melbourne unless provider requires its own safely translated zone), media assets, themes, audiences, message goals and",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.3",
  "section": 9,
  "title": "Business-system AI researches, verifies and creates the ChatGPT creative brief",
  "requirement": "The Energy With Mark business system researches each proposed topic, aiming at the appropriate customer segment and a concrete conversion objective. It verifies relevant current Australian solar, battery, electricity, grant, eligibility and market facts using dated",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.4",
  "section": 9,
  "title": "ChatGPT authors professional platform-specific posts from the brief",
  "requirement": "ChatGPT, rather than the backend research engine, is the main creative author. It receives the exact 9.3 brief and prepares finished, distinctive Australian-English social posts for each designated platform: high-quality opening/hook, platform-appropriate caption/b",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.5",
  "section": 9,
  "title": "ChatGPT selects and/or creates the finished professional images and returns the whole creative package for approval",
  "requirement": "ChatGPT is also accountable for delivering the actual final visuals, not simply suggesting an image prompt or leaving image design to Mark. It first evaluates the available branded, owned/licensed Energy With Mark library for suitable non-repetitive photography and",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.6",
  "section": 9,
  "title": "AI plans video around practical batch recording",
  "requirement": "Where Mark's on-camera explanation adds credibility, AI prepares a short batch of practical scripts, speaking notes, recording instructions, shot lists, filming order and relevant customer questions. The owner records a batch when convenient rather than producing o",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.7",
  "section": 9,
  "title": "AI prepares the edited video and required formats",
  "requirement": "For each video concept, AI prepares or produces appropriate cuts, vertical/square/horizontal platform outputs, subtitles, legible overlays, branded end cards, cover/thumbnail, music rights confirmation and final title/caption. Check sound/video quality, aspect rati",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.8",
  "section": 9,
  "title": "Every platform version is previewed accurately",
  "requirement": "Each candidate stores the exact approved text, media files, video length, thumbnails, link, tags, requested platform/account and intended publication date/time; preview the final actual media at a mobile-friendly scale. The system verifies that assets exist and are",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.9",
  "section": 9,
  "title": "Expert AI quality control and factual review precede owner approval",
  "requirement": "AI applies visual design, marketing, copyediting, energy-industry accuracy, branding, permissions, platform policy, Australian advertising/trade practice and working-link checks. Reject/regenerate weak posts automatically before showing them to Mark. Variants need ",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.10",
  "section": 9,
  "title": "Owner reviews and approves one batch of finished posts",
  "requirement": "One gallery/calendar workspace displays ten (or any practical number of) finished publication items with exact rendered media, platform-specific copy, target accounts and calendar slots. Mark can approve all, select some, request item-specific changes or reject/hol",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.11",
  "section": 9,
  "title": "System packages the exact authorised batch for ChatGPT",
  "requirement": "After owner approval, the system creates a machine-readable and human-readable durable publishing work order including every approved channel action, media access, scheduling time, content hashes, no-edit authority, stable approval token/idempotency key and callbac",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.12",
  "section": 9,
  "title": "AI chooses the right no-additional-cost route for each platform/action",
  "requirement": "Routing priority per item, based on verified current availability and permissions: (a) the existing connected Metricool MCP for FB/IG/TikTok/YouTube formats that it supports inside the 20/month Free limit, (b) an actually connected Buffer Free account/channel if us",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.13",
  "section": 9,
  "title": "ChatGPT Work schedules the owner-approved posts in one controlled execution",
  "requirement": "For an approved ten-post batch, Work obtains only verified approval data and logs into any needed platforms through its own authorised browser session. It creates/schedules each exact item at its exact allowed time, whether through free Metricool, Buffer or directl",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.14",
  "section": 9,
  "title": "Scheduler results are independently verified before returning success",
  "requirement": "Immediately after attempting each schedule, read back the provider's queue, exact account/channel, text/media, scheduled timestamp and provider post ID/UUID or planner link. Persist a provider audit/evidence packet including the provider's recorded state and last r",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.15",
  "section": 9,
  "title": "Business system receives completion evidence from ChatGPT and updates Today",
  "requirement": "Work returns a signed/traceable batch result containing stable action keys, provider, account, real post ID/queue link, scheduled date, readback proof and any exceptions. Prefer a tested supported direct app/connector write to the same approval/workspace record or ",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.16",
  "section": 9,
  "title": "AI monitors actual publication, not merely scheduled state",
  "requirement": "At/after due time, independently confirm whether each platform post actually became publicly visible with the correct text/media and canonical live URL/post ID. A provider scheduled or queued result is not proof it published. For unsupported post types requiring no",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.17",
  "section": 9,
  "title": "Social outcomes feed website and customer growth decisions",
  "requirement": "Use genuine platform analytics and working source-tagged links where supported to identify useful reach, interaction, relevant enquiries, calculator visits, assessment requests and ultimately actual opportunities, while distinguishing metrics obtained from publishe",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "9.18",
  "section": 9,
  "title": "The publishing operation has a real zero-cost, reliable fallback and proof gates",
  "requirement": "Before production use, Work inspects the social creative engine, original image/video library, brand graphics, provider accounts, media transport, permissions, scheduling APIs/MCP and browser paths. Ready: demonstrate finished content gallery with hashes and calend",
  "area": "Social media and video",
  "entry": "/crm/social/"
 },
 {
  "id": "10.1",
  "section": 10,
  "title": "One secure business system and one owner workspace",
  "requirement": "The owner opens one Energy With Mark application with one consistent Today, Customers, Opportunities, Tasks, Marketing, Documents and AI Activity experience. Remove or retire redundant interfaces only after protecting records, working production paths, domain/email",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.2",
  "section": 10,
  "title": "AI maintains one canonical customer, property and opportunity relationship",
  "requirement": "Use a durable Customer → Property → Opportunity model with multiple contacts, property/service locations, source relationships and repeat opportunities where genuinely necessary. One customer can own several properties and one property can have successive solar/bat",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.3",
  "section": 10,
  "title": "Every permitted new enquiry is captured and reconciled automatically",
  "requirement": "Recognise genuine website quick-check opt-ins, detailed calculator handoffs, free assessment requests, emails, eligible incoming messages, book-a-call requests, partner appointment details and owner-entered canvassing/customer notes. Validate and deduplicate before",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.4",
  "section": 10,
  "title": "Opportunity status and customer timeline always reflect real events",
  "requirement": "Show clearly where each customer stands: new enquiry, booked conversation, awaiting bill/evidence, assessment preparation/review/sent, customer discussion, preparing a Class A OpenSolar proposal, proposal presented, accepted/declined/deferred, Class A handover, own",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.5",
  "section": 10,
  "title": "Customer files and evidence stay organised and private",
  "requirement": "Attach submitted electricity bills, photos, assessment PDFs, OpenSolar proposal links, approved cover emails, source records and actual handover metadata to the right customer and property. Keep customer document names intelligible, versions traceable and access ap",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.6",
  "section": 10,
  "title": "Today gives a plain-English business-at-a-glance summary",
  "requirement": "On opening Today, show new enquiries, active sales opportunities, proposals awaiting customer decisions, today's confirmed appointments, a realistic ordered plan and only material exceptions. Distinguish work created, work sent, provider-verified work and customer ",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.7",
  "section": 10,
  "title": "AI automatically builds and adapts the daily work plan",
  "requirement": "Default working hours are Monday–Friday, 08:30–16:30 Australia/Melbourne, with protected lunch of at least 45 minutes and approximately 45–60 minutes of distributed flexibility. Schedule fixed commitments first and prioritise urgent customer promises/deadlines → ne",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.8",
  "section": 10,
  "title": "Google Calendar is a verified source for confirmed appointments and availability",
  "requirement": "Synchronise actual confirmed consultations, site visits, personal commitments and unavailable blocks with the owner's Google Calendar under the previously chosen split: Google Calendar for confirmed appointments/absence, Energy With Mark for internal work tasks. Ve",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.9",
  "section": 10,
  "title": "Booking respects the owner, the customer and travel time",
  "requirement": "Offer normal weekday consultation times first. Consider evenings or weekends only when a customer genuinely needs them and the owner agrees; do not turn weekends into routine working hours. Allocate site-visit travel and preparation time using real locations/approp",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.10",
  "section": 10,
  "title": "Owner absence is a hard block while safe AI work continues",
  "requirement": "Mark can mark a single afternoon, several days or a holiday as unavailable. AI must not offer or move appointments into that block. While the owner is away, continue only already-authorised lead capture, routine communications, research, assessments awaiting later ",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.11",
  "section": 10,
  "title": "Every Today task opens one complete customer-workspace action",
  "requirement": "Tapping a task opens the associated history, property details, evidence, AI-prepared material, due date, proposed next action and relevant buttons. Tasks support completing, deferring, correcting, delegating to authorised automation or choosing “Handle this a diffe",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.12",
  "section": 10,
  "title": "One universal context-aware ChatGPT assistant supports the whole business",
  "requirement": "The owner can ask one assistant to explain a customer, prepare a call, draft a reply, revise an assessment, adjust the day, investigate a campaign or explain a technical issue in plain English. It uses the exact authorised customer/task context, distinguishes curre",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.13",
  "section": 10,
  "title": "Emails, supported messages and responses remain connected to the right record",
  "requirement": "Incoming and outgoing customer correspondence is linked to its original customer/property/opportunity whenever authorised Gmail or another channel genuinely provides data. AI prepares appropriate replies, tracks promised follow-ups and recognises customer acceptanc",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.14",
  "section": 10,
  "title": "Calls, consultations and manually obtained facts update customer history",
  "requirement": "Before a booked conversation, present a one-screen briefing with current proposal stage, latest evidence, previous promises and sensible questions. Afterwards, Mark can enter or dictate notes or correct any supported automatic capture. The system makes a structured",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.15",
  "section": 10,
  "title": "Essential approvals are consolidated without weakening established gates",
  "requirement": "Present assessments with their personalised cover emails for one exact customer-delivery approval; owner-reviewed Class A customer-facing proposal content at its agreed gate; and finished social items as one exact batch approval under Section 9. The Section 8 lawfu",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.16",
  "section": 10,
  "title": "Midday catch-up, unfinished tasks and end-of-day handover are automatic",
  "requirement": "Around the middle of the working day, compare actual completed actions with the schedule, verify what genuinely happened, revise the remainder and show the next useful task. Unfinished work carries over intelligently without losing promised customer deadlines or qu",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.17",
  "section": 10,
  "title": "Alerts are restrained, relevant and actually deliverable",
  "requirement": "Use the in-app Today schedule and appropriate verified Android/mobile or other existing notifications for imminent confirmed appointments, material schedule changes and urgent business exceptions only. Routine AI activity belongs in the dashboard and AI Activity hi",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.18",
  "section": 10,
  "title": "Routine AI execution, error recovery and audit are built in",
  "requirement": "Use one durable task/event orchestration design with identity, ownership, retries, deduplication, provider-safe limits, permission checks and clear evidence per attempted action. Diagnose and automatically correct routine transient issues only inside existing owner",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.19",
  "section": 10,
  "title": "Reporting separates effort, evidence and actual business results",
  "requirement": "The dashboard can explain where leads came from, which customers requested assessments, how proposals are advancing, which actions need owner attention, and which marketing efforts resulted in meaningful enquiries. Separate calculated savings from verified savings,",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "10.20",
  "section": 10,
  "title": "The complete owner operating loop is production-tested and zero-extra-cost",
  "requirement": "Ready: one functioning secured interface, representative customer data, correct tasks/calendar permissions, integrations and backups, decision gates, privacy controls, queue recovery tests and verified $0 incremental cost. In Use: actual new or existing real custom",
  "area": "CRM / Today / communications",
  "entry": "/crm/"
 },
 {
  "id": "11.1",
  "section": 11,
  "title": "One authoritative production application and source of truth",
  "requirement": "The Energy With Mark owner uses one production business-system interface, attached to the owner-approved public domain and reliable website intake. Identify the real canonical repository, deployed code revision, hosting account, database, storage, job scheduler, do",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.2",
  "section": 11,
  "title": "Safely replace and retire rejected interfaces",
  "requirement": "The previously rejected business interface must not remain a competing owner experience. Inventory old and test deployments; identify useful code and valid customer/business data that must be retained; protect public website, domain, mail identity, authorised integ",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.3",
  "section": 11,
  "title": "Canonical data migration, integrity and tested recovery",
  "requirement": "Map customers, properties, enquiries, opportunities, consent, documents, owner approvals, source/provider identifiers and chronological history into the approved single CRM. Deduplicate with conflict flags and provenance rather than silently discarding existing leg",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.4",
  "section": 11,
  "title": "Secure identity, permissions and authorisation boundaries",
  "requirement": "The owner accesses the system through properly verified secure authentication, session management and least-privilege permissions. Protect admin/deployment endpoints; scope Gmail, Calendar, Drive, social channels, GitHub and platform secrets to the actions actually",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.5",
  "section": 11,
  "title": "Privacy, consent, retention and legal records",
  "requirement": "Apply Australian privacy and electronic-marketing obligations to collected visitor/CRM data, electricity bills, uploaded photographs, communications, prospecting contacts and automated research. Track source, purpose, legal basis where required, opt-outs/suppressio",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.6",
  "section": 11,
  "title": "Hosting, database, quota and storage capacity stay within proven limits",
  "requirement": "Audit actual Cloudflare/Workers/D1 capacity, bandwidth/CPU/storage constraints, queued jobs, object/media size limits, log retention and any useful existing Railway capability. The final platform may retain safe working infrastructure or replace it, but must show m",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.7",
  "section": 11,
  "title": "One real integration register with verified ownership and cost",
  "requirement": "Create an in-system register of each connected provider: business purpose, account identity, read/write permissions, trigger capability, free usage limits, quotas, expiry/token health, retry rules, technical owner, provider evidence link and manual alternative. Cov",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.8",
  "section": 11,
  "title": "ChatGPT and the business system use an achievable, testable handoff",
  "requirement": "Use included ChatGPT Plus/Work capabilities where they genuinely reduce custom coding or paid dependencies. Research each proposed automation's actual mechanism: direct plugin action, connected app, Work-browser operation, explicit owner-launched job, provider-nati",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.9",
  "section": 11,
  "title": "Finished files and visual assets move intact across systems",
  "requirement": "Transmit actual approved image/video files, electricity bills, assessments, customer cover emails, branded PDFs and metadata through supported transport rather than using only file names or prompts. Validate file type, size, expected customer/post association, vers",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.10",
  "section": 11,
  "title": "Durable event handling and scheduled work without fragile chat sessions",
  "requirement": "Design one durable queue/event contract for approvals, customer intake, email follow-ups, calendar tasks, campaign execution, social scheduling, provider verification and aftercare. Each unit records trigger, permission, owner policy, idempotency key, status, next ",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.11",
  "section": 11,
  "title": "Safe retries, duplicates and cross-provider reconciliation",
  "requirement": "Before retrying an uncertain side-effect, check whether the provider already accepted it: an email may already have been sent, an appointment created, a social post queued, or a document delivered. Match immutable provider IDs and content hashes where supported. Re",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.12",
  "section": 11,
  "title": "AI activity is transparent, factual and owner-friendly",
  "requirement": "Keep a concise Today health summary with genuine exceptions, and a separate searchable AI Activity log showing who or what initiated each action, authorised scope, source data, provider call, resulting IDs, evidence and next action. Distinguish prepared, attempted,",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.13",
  "section": 11,
  "title": "Prevent, detect and recover from operational failures",
  "requirement": "Continuously check the real core journeys—not only server health—including website form submission, CRM capture, approved assessment delivery, lawful follow-up execution, calendar synchronisation, social scheduling/publication and provider results arriving back int",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.14",
  "section": 11,
  "title": "Test code and business journeys before each production change",
  "requirement": "Use reproducible source control, automated checks and realistic fixtures for all critical changes; reject broken code and regressions before deployment. Include privacy and consent tests, one-customer/multi-property CRM handling, time zone edge cases, PDF/media val",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.15",
  "section": 11,
  "title": "Protect against malicious content and unintended AI actions",
  "requirement": "Treat external emails, websites, uploaded documents, social research, prospect data, link previews and provider responses as untrusted input. Prevent instructions inside these sources from overriding owner policies, extracting CRM data, sending unauthorised message",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.16",
  "section": 11,
  "title": "Fast, accessible, mobile-ready owner and customer experiences",
  "requirement": "The public site and owner interface should remain usable and professionally branded on Android and desktop, with legible controls, simple navigation, clear failure messages, fast common operations and appropriate accessibility. Mobile owner tasks must be possible w",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.17",
  "section": 11,
  "title": "Business continuity and incident response",
  "requirement": "Define what happens if hosting, domain, connected Gmail, Calendar, Drive, ChatGPT/Work, an assessment renderer or a social scheduler becomes unavailable. Preserve contact records, owner promises, the minimum intake path and recovery instructions. Provide secure inc",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.18",
  "section": 11,
  "title": "Controlled deployment, rollback and verified domain routing",
  "requirement": "Release changes through a documented safe deployment path with source commit, environment secrets, schema migration, smoke checks, provider readback and rollback decision points. Confirm that energywithmark.com.au public pages and control.energywithmark.com.au owne",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.19",
  "section": 11,
  "title": "AI maintains the system within safe owner-approved limits",
  "requirement": "The system checks its own task queues, connector health, storage and routine failure logs, proposes or applies bounded safe maintenance, and creates a simple Today task for issues requiring credentials, a real provider consent screen or risk approval. The owner sho",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "11.20",
  "section": 11,
  "title": "Infrastructure is proven reliable, recoverable and free of incremental cost",
  "requirement": "Ready: canonical production architecture documented; real permission/cost/quota register and durable transport/queue shown; backups and restore tested; security, monitoring, rollback and decisive go/no-go criteria demonstrated. In Use: genuine customer or approved-",
  "area": "Infrastructure and operational reliability",
  "entry": "/crm/setup/"
 },
 {
  "id": "12.1",
  "section": 12,
  "title": "Produce one authoritative implementation and activation mandate",
  "requirement": "Assemble one comprehensive, internally consistent instruction for ChatGPT Work and connected implementation tools, with this complete v2.33 master audit and the historical source evidence as attachments/references. Name the system owner, real canonical resources, p",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.2",
  "section": 12,
  "title": "Verify current live reality before deciding what to change",
  "requirement": "Inspect the actual GitHub repositories and branches, deployed revisions, production URLs, Cloudflare account/quotas and database, website flows, available customer data, connected Gmail/Calendar/Drive, social scheduling and relevant OpenSolar handoffs using authori",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.3",
  "section": 12,
  "title": "Create an efficient dependency-driven critical-path build plan",
  "requirement": "Translate all 190 approved workflows—including the final twenty acceptance and activation workflows—into one dependency/owner/action/verification matrix. Prioritise working public website intake, credible calculators, customer CRM/Today, genuine customer response, ",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.4",
  "section": 12,
  "title": "Activate an effective Australia-wide public acquisition website",
  "requirement": "Publish and verify a fully branded, responsive, search-visible website with working 60-second check, deeper energy comparison/report, free bill upload/assessment and consultation/contact paths. Every real form must create/link correct records and tasks, preserve cu",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.5",
  "section": 12,
  "title": "Activate one owner CRM, Today planner and communication workspace",
  "requirement": "Deploy and verify the sole authoritative owner interface with accurate leads/opportunities, tasks and customer timelines; confirmed Google Calendar appointments; email or message associations; pending approvals; AI preparation tasks; scheduled work; and clear excep",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.6",
  "section": 12,
  "title": "Activate the complete assessment and advisory-to-proposal journey",
  "requirement": "Verify customer bill intake and secure files; realistic engineering/tariff/incentive assumptions; quality-assured branded PDF assessments; matching personalised customer emails; the specifically approved owner approval gate and send verification; follow-up/consulta",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.7",
  "section": 12,
  "title": "Activate acceptance, Class A handover, installation and customer aftercare",
  "requirement": "Implement the actual authorised states from proposal acceptance through Class A handover, customer communication, installation date changes, owner confirmations of expected versus actually completed installation, separate final-payment-request acknowledgement, afte",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.8",
  "section": 12,
  "title": "Activate lawful prospecting, lead re-engagement and partner growth",
  "requirement": "Implement prioritised Australia-wide new-customer discovery, prior-lead follow-up, partner referrals and reply handling under Section 8's standing owner authority, Australian legal requirements, valid contact basis, provider rules and suppression controls. Create g",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.9",
  "section": 12,
  "title": "Activate professional social and video production-to-publishing",
  "requirement": "Implement a complete creative pipeline: verified research briefs, ChatGPT professional platform-native captions and actual owned/licensed or original images/video files, authentic returned assets in the one business-system approval gallery, exact batch approval, su",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.10",
  "section": 12,
  "title": "Prove every ChatGPT/Work handoff and native automation boundary",
  "requirement": "For every proposed AI delegation, document the actual supported input transport, triggering party, privacy limits, execution/session assumptions, tool permissions, file sizes, output destination, status reconciliation and repeatability. Perform a representative rou",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.11",
  "section": 12,
  "title": "Connect and independently verify external services",
  "requirement": "Inspect and test the correct Gmail sender/reply-to, Google Calendar read/write boundaries, Drive storage and document permissions, domain/DNS/TLS, GitHub and hosting access, social-platform/scheduler accounts and Class A/OpenSolar connections where supported. Confi",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.12",
  "section": 12,
  "title": "Consolidate data and permanently retire superseded owner interfaces",
  "requirement": "Backup and reconcile actual customer/business records, approvals, contacts, history, consent, assets and key integrations before migration or destructive action. Demonstrate recovery, move to one canonical production database/interface, verify data totals and repre",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.13",
  "section": 12,
  "title": "Automate tests, security checks and real provider reconciliation",
  "requirement": "Run relevant calculations, privacy, permission, marketing-consent, approval-hash, customer/property association, accessibility, performance, upload, messaging, file transfer, DST/timezone, duplicate/side-effect, queue/retry and recovery tests. Use staging or fixtur",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.14",
  "section": 12,
  "title": "Execute production deployments and rollback safeguards",
  "requirement": "Use the chosen canonical source and existing authorised zero-additional-cost hosting to make, verify and document incremental production releases. Before cutover preserve a usable rollback and verified data backup; after each cutover test real public and owner URLs",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.15",
  "section": 12,
  "title": "Run genuine owner acceptance on a normal working day",
  "requirement": "Give the owner a simple desktop/Android walkthrough using the single production interface: how to open Today, inspect a new lead, view an assessment, approve/revise the exact customer email and PDF, inspect an OpenSolar proposal, approve a social batch and see whet",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.16",
  "section": 12,
  "title": "Measure business outcomes and prioritise fixes by revenue impact",
  "requirement": "Report verified traffic/enquiries, assessment requests, contact attempts under lawful authority, real replies, booked consultations, completed assessments, proposal progression, accepted jobs and actual owner commission only when verified. Prioritise broken high-va",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.17",
  "section": 12,
  "title": "Enforce Ready → In Use → Operational independently for every workflow",
  "requirement": "Each of Sections 1–12 and every important individual journey/component has a dated evidence ledger: Ready requires deployed functioning capability and appropriate preconditions; In Use requires at least one genuine correctly attributed production activity; Operatio",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.18",
  "section": 12,
  "title": "Maintain a continuously actionable defect and blocker register",
  "requirement": "For any critical failure store impact on customers/revenue, reproducible evidence, actual owner, technical or provider root cause where known, next safe action and verification criterion. Automatically work through independent high-priority problems without repeate",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.19",
  "section": 12,
  "title": "Deliver usable owner instructions and a complete durable handover pack",
  "requirement": "Provide one downloadable and versioned package containing the authoritative master audit, final Work implementation mandate, dependency/test/acceptance matrix, production architecture and inventory, chosen actual connector methods, operating instructions, secure ba",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 },
 {
  "id": "12.20",
  "section": 12,
  "title": "Final activation and ongoing proof of the complete business system",
  "requirement": "The accountable implementation agent must execute the approved work, not finish by recommending somebody else implement it. Report status at meaningful intervals without repeatedly waiting for optional signoffs; finish each safe priority then advance to the next. R",
  "area": "Integrated acceptance",
  "entry": "/crm/release/"
 }
]);
