// Owner-only browser drafting. Figures are typed and confirmed by the owner.
// No network, AI, Lark, CRM write, customer send, or hidden persistence.
const money = n => new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",maximumFractionDigits:0}).format(n);
const number = n => new Intl.NumberFormat("en-AU",{maximumFractionDigits:1}).format(n);
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const multi = value => esc(value).replace(/\r?\n/g,"<br>");
const parse = value => value === "" || value == null ? NaN : Number(value);
const bounded = (n,min,max) => Number.isFinite(n) && n >= min && n <= max;
export function isEligibleForDraft(item) {
  return Boolean(item && !["closed","closed_not_proceeding","declined","complete"].includes(String(item.status||"").trim().toLowerCase()) &&
    !["closed","closed_not_proceeding","declined","complete"].includes(String(item.stage||"").trim().toLowerCase()));
}
export function assessOwnerInputs(input) {
  const bill = parse(input.annual_bill_aud), usage = parse(input.annual_usage_kwh);
  const pv = parse(input.solar_kw), battery = parse(input.battery_kwh || "0");
  const saveLo = parse(input.savings_low_aud), saveHi = parse(input.savings_high_aud);
  const costLo = parse(input.cost_low_aud), costHi = parse(input.cost_high_aud);
  const errors = [];
  if(!bounded(bill,1,100000000)) errors.push("Enter the annual electricity cost from checked evidence.");
  if(!bounded(pv,0.1,1000)) errors.push("Enter a proposed solar size between 0.1 and 1,000 kW.");
  if(!bounded(battery,0,10000)) errors.push("Battery size must be a non-negative usable kWh figure.");
  if(!bounded(saveLo,1,100000000) || !bounded(saveHi,1,100000000) || saveLo>saveHi || saveHi>bill)
    errors.push("Enter a realistic annual savings range, in order, not greater than the annual bill.");
  if(!bounded(costLo,1,100000000) || !bounded(costHi,1,100000000) || costLo>costHi)
    errors.push("Enter the indicative installed price range from low to high.");
  if(!bounded(usage,0,100000000) && String(input.annual_usage_kwh||"").trim()!=="")
    errors.push("Annual electricity usage must be a valid kWh amount or blank.");
  if(String(input.evidence||"")!=="bill_reviewed" && String(input.evidence||"")!=="preliminary")
    errors.push("Select whether the owner reviewed a bill or is using preliminary information.");
  if(String(input.evidence_note||"").trim().length<12) errors.push("Explain where the annual bill and savings assumptions came from.");
  if(String(input.assumptions||"").trim().length<20) errors.push("Record at least one important assumption or missing check.");
  if(String(input.recommendation||"").trim().length<20) errors.push("Write a short, qualified recommendation.");
  if(input.owner_checked!==true) errors.push("Confirm you personally reviewed the figures before creating the draft.");
  if(errors.length) return {ok:false,errors};
  const annualRemainingLow = Math.max(0,bill-saveHi);
  const annualRemainingHigh = Math.max(0,bill-saveLo);
  const tenYearBenefitLow = saveLo*10-costHi;
  const tenYearBenefitHigh = saveHi*10-costLo;
  return {ok:true, errors:[], figures:{
    annualBill:bill, annualUsage:bounded(usage,0,100000000)?usage:null, solarKw:pv,
    batteryKwh:battery, savingsLow:saveLo, savingsHigh:saveHi,
    costLow:costLo, costHigh:costHi, annualRemainingLow, annualRemainingHigh,
    paybackLow:costLo/saveHi, paybackHigh:costHi/saveLo,
    tenYearBenefitLow, tenYearBenefitHigh,
    noChangeTenYear:bill*10,
    newTenYearCostsLow:annualRemainingLow*10+costLo,
    newTenYearCostsHigh:annualRemainingHigh*10+costHi
  }};
}
export function makePrintableDraft(item, input) {
  if(!isEligibleForDraft(item)) return {ok:false,errors:["This enquiry or opportunity is closed. No new draft can be prepared."]};
  if(!item || !item.id || !item.reference) return {ok:false,errors:["The CRM enquiry is missing its reference."]};
  const calculation=assessOwnerInputs(input);
  if(!calculation.ok) return calculation;
  const f=calculation.figures;
  const hasBill = Array.isArray(item.bill_documents) && item.bill_documents.length>0;
  const quality=input.evidence==="bill_reviewed" && hasBill ? "Owner-reviewed bill available in CRM" :
    input.evidence==="bill_reviewed" ? "Owner states a bill was reviewed; no file is currently attached" : "Preliminary information only; not bill verified";
  const location=[item.property_name,item.property_address,item.property_suburb,item.property_state,item.postcode].filter(Boolean).map(esc).join(", ") || "Property location to be confirmed";
  const pill=(label,value)=>'<div class="pill"><small>'+label+'</small><strong>'+value+'</strong></div>';
  const row=(label,value)=>'<div class="fact"><span>'+label+'</span><strong>'+value+'</strong></div>';
  const stage='INTERNAL DRAFT · OWNER REVIEW REQUIRED · NOT A QUOTE';
  const name=esc(item.name||"Customer");
  const reference=esc(item.reference);
  const colorBar = (fraction,tone) => '<div class="bar"><span class="'+tone+'" style="width:'+Math.max(0,Math.min(100,Math.round(fraction*100)))+'%"></span></div>';
  const html=[
'<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Assessment draft ',reference,' | Energy With Mark</title>',
'<style>',
'@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#e7ebef;color:#132c47;font:15px/1.5 Arial,Helvetica,sans-serif}',
'.toolbar{display:flex;gap:14px;align-items:center;justify-content:center;background:#132c47;color:white;padding:13px}.toolbar button{padding:10px 18px;border:0;border-radius:6px;background:#f4bc55;color:#102842;font-weight:700;cursor:pointer}',
'.sheet{width:210mm;min-height:297mm;margin:14px auto;background:white;padding:20mm 18mm 18mm;position:relative;box-shadow:0 3px 16px #0002;page-break-after:always}',
'.brand{font-weight:800;letter-spacing:.05em;color:#123456}.kicker{color:#28704f;text-transform:uppercase;letter-spacing:.1em;font-size:11px;font-weight:800}.title{font-size:34px;line-height:1.15;margin:16px 0 12px}.subtitle{font-size:19px;color:#335572}.muted{color:#52677e}.hero{display:flex;gap:18px;align-items:flex-end;border-top:4px solid #d6aa50;border-bottom:1px solid #dae3e9;padding:26px 0}.hero .copy{flex:1}.hero img{width:120px;height:150px;object-fit:cover;object-position:top;border-radius:10px}',
'.watermark{font-size:10px;letter-spacing:.08em;color:#975d08;background:#fff4dc;border:1px solid #f2d9a5;padding:9px 12px;margin:12px 0;border-radius:6px;font-weight:700}',
'.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:22px 0}.pill{border-radius:10px;background:#f1f6f5;border:1px solid #d9e6de;padding:18px 11px}.pill small{display:block;color:#4c6470;font-size:11px}.pill strong{display:block;font-size:20px;line-height:1.3;margin-top:8px}',
'h2{font-size:24px;margin:20px 0 9px}h3{font-size:16px;margin:18px 0 8px}.fact{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid #e5edf1;padding:10px 0}.fact strong{text-align:right}',
'.bar{background:#e9edef;border-radius:15px;height:18px;overflow:hidden;margin:8px 0 15px}.bar span{display:block;height:100%;border-radius:15px}.bar .baseline{background:#e1a655}.bar .reduced{background:#3a946b}',
'.panel{padding:16px;background:#f1f6f5;border-left:4px solid #3a946b;margin:15px 0}.panel.warn{background:#fff5e6;border-color:#d59f43}.note{padding:12px;background:#f7f9fb;border-radius:8px;margin:13px 0;white-space:normal;overflow-wrap:anywhere}.footer{position:absolute;bottom:12mm;left:18mm;right:18mm;font-size:10px;color:#647687;border-top:1px solid #cfdbe1;padding-top:8px;display:flex;justify-content:space-between}',
'.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}.fine{font-size:12px;line-height:1.55;color:#52677e}.emphasis{font-size:27px;color:#25724f;font-weight:800}.spaced{margin-top:25px}',
'@media print{body{background:white}.toolbar{display:none}.sheet{margin:0;box-shadow:none;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}}@media screen and (max-width:760px){.sheet{width:100%;min-height:0;margin:8px 0;padding:22px}.hero img{width:88px;height:108px}.grid{grid-template-columns:1fr}.two{grid-template-columns:1fr}.footer{position:static;margin-top:30px}}',
'</style></head><body>',
'<div class="toolbar"><span>Private owner draft — nothing has been sent or saved to CRM.</span><button id="print">Print / Save as PDF</button></div>',
'<section class="sheet"><div class="brand">ENERGY WITH MARK</div><div class="kicker">Solar · Batteries · Energy Advice</div>',
'<div class="hero"><div class="copy"><div class="kicker">Free energy assessment · draft</div><h1 class="title">A clearer picture of your energy options.</h1><div class="subtitle">Prepared for ',name,'</div><p class="muted">',location,'</p></div><img alt="Mark, your energy adviser" src="https://energywithmark.com.au/assets/brand/mark-front.webp"></div>',
'<div class="watermark">',stage,'</div><h2>Your three big questions</h2><div class="grid">',
pill('Possible yearly savings',money(f.savingsLow)+'–'+money(f.savingsHigh)),
pill('Solar size to investigate',number(f.solarKw)+' kW'),
pill('Indicative installed cost',money(f.costLow)+'–'+money(f.costHigh)),
'</div><div class="panel"><strong>First look, not a promise.</strong> These are owner-entered planning figures. Final performance, pricing, incentives and suitability need independent checks.</div>',
'<h3>What this is based on</h3>',row('Evidence level',esc(quality)),row('Enquiry reference',reference),
'<p class="fine">The figures have been entered for an internal assessment draft. They are not guaranteed savings or a final installer design. Your actual results depend on tariffs, usage timing, export rates, equipment, installation and other site factors.</p>',
'<div class="footer"><span>Energy With Mark · energywithmark.com.au · 0434 151 237</span><span>1 / 3 · INTERNAL DRAFT</span></div></section>',
'<section class="sheet"><div class="brand">ENERGY WITH MARK</div><div class="watermark">',stage,'</div><h2>Where you are now — and what could change</h2>',
row('Current annual electricity cost (owner-entered)',money(f.annualBill)),
f.annualUsage!==null?row('Annual grid usage (owner-entered)',number(f.annualUsage)+' kWh'):'',
'<div class="spaced"><strong>Annual electricity costs: current</strong>',colorBar(1,'baseline'),
'<strong>Possible remaining annual bill, after the modelled option</strong>',colorBar(f.annualRemainingHigh/f.annualBill,'reduced'),'</div>',
'<div class="grid">',
pill('Current bill per year',money(f.annualBill)),
pill('Possible bill after improvements',money(f.annualRemainingLow)+'–'+money(f.annualRemainingHigh)),
pill('Indicative simple payback',number(f.paybackLow)+'–'+number(f.paybackHigh)+' years'),
'</div><h2>The option being investigated</h2>',
row('Solar capacity',number(f.solarKw)+' kW'),
row('Usable battery storage',f.batteryKwh>0?number(f.batteryKwh)+' kWh (indicative)':'No battery modelled'),
row('Indicative price range',money(f.costLow)+'–'+money(f.costHigh)),
'<div class="panel"><strong>Savings and payback are indicative only.</strong> Payback is installed cost divided by modelled annual savings. No finance cost, maintenance, replacement or tariff changes are included.</div>',
'<h3>What if nothing changes?</h3><p>At the owner-entered current annual bill, ten years of unchanged annual electricity costs would be ',money(f.noChangeTenYear),'. This is a simple comparison, not a prediction of future prices.</p>',
'<div class="footer"><span>Enquiry ',reference,' · Energy With Mark</span><span>2 / 3 · INTERNAL DRAFT</span></div></section>',
'<section class="sheet"><div class="brand">ENERGY WITH MARK</div><div class="watermark">',stage,'</div><h2>A ten-year comparison</h2>',
'<p>This illustration holds the current annual bill and estimated yearly savings constant for ten years. It includes the upfront indicative installed price range, but excludes finance, maintenance, replacements, performance decline, tariffs and inflation.</p>',
'<div class="grid">',
pill('No change · 10-year bill',money(f.noChangeTenYear)),
pill('Option · 10-year bill + cost',money(f.newTenYearCostsLow)+'–'+money(f.newTenYearCostsHigh)),
pill('10-year net benefit (or loss)',money(f.tenYearBenefitLow)+'–'+money(f.tenYearBenefitHigh)),
'</div><h2>Assumptions and evidence</h2><div class="note"><strong>Source and checks</strong><p>',multi(input.evidence_note),'</p></div>',
'<div class="note"><strong>Important assumptions or missing checks</strong><p>',multi(input.assumptions),'</p></div>',
'<h2>My initial advice</h2><div class="note">',multi(input.recommendation),'</div>',
'<div class="panel warn"><strong>Government incentives and rebates:</strong> not included in the figures above. Eligibility, amounts and available schemes must be checked for the property and installation date. The price range must be treated as a guide, not an installer quote.</div>',
'<h3>Who does what?</h3><p class="fine">Energy With Mark provides the initial review and advice without charging you. Energet may help arrange an introduction. An installation partner, including Class A Energy Solutions where applicable, verifies the site and any final design, quote and installation. If you buy a system through a partner, the partner pays Energy With Mark a commission after the required payment milestones.</p>',
'<p class="fine">Next steps: confirm complete bills and tariffs, electricity usage timing, shading and roof suitability, switchboard and meter details, installer design, current incentives, and a written price. Do not access roofs or electrical equipment yourself for this review.</p>',
'<div class="footer"><span>Energy With Mark · mark@energywithmark.com.au</span><span>3 / 3 · INTERNAL DRAFT</span></div></section>',
'</body></html>'
].join("");
  return {ok:true,errors:[],figures:f,html,quality};
}
export function openOwnerDraft(item,input,openWindow) {
  const output=makePrintableDraft(item,input);
  if(!output.ok) return output;
  const popup=openWindow("", "_blank");
  if(!popup) return {ok:false,errors:["Your browser blocked the new draft tab. Allow this one pop-up and try again."]};
  popup.document.open();
  popup.document.write(output.html);
  popup.document.close();
  const button=popup.document.getElementById("print");
  if(button) button.addEventListener("click",()=>popup.print());
  return {ok:true,errors:[],figures:output.figures,quality:output.quality};
}
