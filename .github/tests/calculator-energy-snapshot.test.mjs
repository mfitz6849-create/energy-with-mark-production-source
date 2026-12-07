import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../../assets/energy-snapshot-pdf.js", import.meta.url), "utf8");
const calculator = await readFile(new URL("../../calculator.js", import.meta.url), "utf8");
class FakePdf {
  constructor() { this.pages = [[]]; this.page = 1; this.size = 10; this.links = []; this.boxes = []; this.images = []; this.lines = []; }
  setFont() {} setFontSize(v) { this.size = v; }
  setTextColor() {} setFillColor() {} setDrawColor() {} setLineWidth() {}
  rect() {}
  roundedRect(x, y, w, h) { this.boxes.push({ page: this.page, x, y, w, h }); }
  circle() {}
  line(x1, y1, x2, y2) { this.lines.push({ page: this.page, x1, y1, x2, y2 }); }
  addImage(data, type, x, y, w, h) { this.images.push({ page: this.page, data, type, x, y, w, h }); }
  setProperties() {}
  addPage() { this.pages.push([]); this.page = this.pages.length; }
  setPage(v) { this.page = v; }
  text(value, x, y) { this.pages[this.page - 1].push({ value: Array.isArray(value) ? value.join("\n") : String(value), x, y }); }
  splitTextToSize(value, width) {
    const limit = Math.max(1, Math.floor(Number(width) / (this.size * 0.2)));
    const lines = [];
    for (const para of String(value).split("\n")) {
      let row = "";
      for (const word of para.split(/\s+/)) {
        if ((row + " " + word).trim().length > limit && row) { lines.push(row); row = word; }
        else row = (row + " " + word).trim();
      }
      lines.push(row);
    }
    return lines;
  }
  link(x, y, w, h, value) { this.links.push(value.url); }
}
const sandbox = { jspdf: { jsPDF: FakePdf } };
vm.runInNewContext(source, sandbox);
const create = sandbox.EWMEnergySnapshotPDF.create;
const example = {
  status: "estimate", postcode: "3000", annual_bill_aud: 1806, baseline_confidence: "low",
  scenarios: [
    { name: "No change", status: "baseline", annual_bill_aud: 1806 },
    { name: "Solar option A", size_kw: 3, annual_savings_range_aud: [301, 1341],
      remaining_bill_range_aud: [465, 1505], installed_cost_range_aud: [3242, 5066],
      mid_generation_kwh: 4352, mid_direct_use_kwh: 1523, mid_export_kwh: 2829 },
    { name: "Solar option B", size_kw: 3.5, annual_savings_range_aud: [352, 1368],
      installed_cost_range_aud: [3474, 5428] },
  ],
};
const input = { property_type: "home", postcode: "3000", bill_total: 450, bill_days: 91, existing_solar: "no" };
const flatten = doc => doc.pages.flatMap(page => page.map(row => row.value)).join("\n");

test("public customer PDF has exactly three pages, useful advice and a working next-step link", () => {
  const doc = create({ estimate: example, input });
  const text = flatten(doc);
  assert.equal(doc.pages.length, 3);
  assert.match(text, /Your power options, made simple/);
  assert.match(text, /\$301 to \$1,341/);
  assert.match(text, /full bill before choosing a system/);
  assert.match(text, /GET A FREE PERSONAL BILL CHECK/);
  assert.match(text, /not a quote/i);
  assert.ok(doc.links.some(url => url.includes("/free-assessment/")));
});

test("bill-only cases give advice without invented solar savings, size or prices", () => {
  const limited = { status: "limited", postcode: "3000", annual_bill_aud: 12000, baseline_only: true };
  const doc = create({ estimate: limited, input: { ...input, property_type: "business" } });
  const text = flatten(doc);
  assert.equal(doc.pages.length, 3);
  assert.match(text, /We have not calculated solar savings/);
  assert.match(text, /No system size or price has been assumed/);
  assert.doesNotMatch(text, /\$301|\$3,242|3 kW/);
});

test("battery interest is answered with supported incremental savings, without inventing a price", () => {
  const batteryEstimate = { ...example, battery: {
    status: "indicative_energy_comparison", usable_capacity_kwh: 10,
    incremental_annual_savings_range_aud: [110, 260], installed_cost_aud: null
  } };
  const text = flatten(create({ estimate: batteryEstimate, input: { ...input, battery_interest: "compare" } }));
  assert.match(text, /Consider a battery \(10 kWh\)/);
  assert.match(text, /Possible extra yearly savings: \$110 to \$260/);
  assert.match(text, /No installed price was checked/);
});

test("existing solar changes the advice to checking installed-system performance", () => {
  assert.match(flatten(create({ estimate: example, input: { ...input, existing_solar: "yes" } })), /You already have solar/);
});

test("the original technical appendix remains available; no-change savings corrected to zero", () => {
  assert.match(calculator, /function downloadTechnicalPdf\(\)/);
  assert.match(calculator, /EWMEnergySnapshotPDF\.download/);
  assert.match(calculator, /\["No change", "Keep current supply and equipment", money\(0\), "No new system", money\(estimate\.annual_bill_aud\)/);
});

test("customer action boxes clear the footer and the range chart explains both ends", () => {
  const doc = create({ estimate: example, input });
  const buttons = doc.boxes.filter(box => box.w > 170 && box.h === 28 && box.y >= 210 && box.y <= 255);
  assert.equal(buttons.length, 2, "expect a main action on pages one and three");
  assert.deepEqual(buttons.map(button => button.page), [1, 3]);
  assert.ok(buttons.every(button => button.y + button.h <= 278), "action must clear footer at y=282");
  assert.match(flatten(doc), /Dark blue shows the lower bill estimate/);
  assert.match(flatten(doc), /Light blue shows how much higher it may be/);
  assert.match(flatten(doc), /We estimated it from broad power-price assumptions/);
  assert.match(flatten(doc), /An installer must check the wiring/);
});

test("approved logo and adviser portrait are placed in the branded PDF", () => {
  const doc = create({ estimate: example, input, branding: {
    logoPng: "data:image/png;base64,logo", portraitJpeg: "data:image/jpeg;base64,portrait",
  } });
  const logos = doc.images.filter(image => image.data.endsWith("logo"));
  const portraits = doc.images.filter(image => image.data.endsWith("portrait"));
  assert.equal(logos.length, 3, "show approved logo on all three pages");
  assert.deepEqual(logos.map(image => image.page), [1, 2, 3]);
  assert.equal(portraits.length, 1, "show Mark's portrait on the evidence and advice page");
  assert.equal(portraits[0].page, 3);
  assert.ok(portraits[0].y >= 245 && portraits[0].y + portraits[0].h <= 278, "portrait must stay inside the bottom signature strip");
});
test("ten-year money graph uses the model's actual annual net cumulative values", () => {
  const cashA = [-4154,-3458,-2755,-2044,-1326,-601,131,871,1620,2376,3140];
  const cashB = [-4451,-3637,-2814,-1984,-1144,-296,560,1426,2301,3185,4078];
  const estimateWithCashflow = { ...example,
    scenarios: example.scenarios.map(item => ({
      ...item, cashflows_10_years:
        item.name === "Solar option A" ? cashA.map((cumulative, year) => ({ year, cumulative })) :
        item.name === "Solar option B" ? cashB.map((cumulative, year) => ({ year, cumulative })) :
        undefined,
    })),
  };
  const doc = create({ estimate: estimateWithCashflow, input });
  const txt = flatten(doc);
  assert.equal(doc.pages.length, 3);
  assert.match(txt, /10-YEAR SOLAR MONEY PICTURE/);
  assert.match(txt, /Blue line: \$3,140 at year 10/);
  assert.match(txt, /Gold line: \$4,078/);
  assert.match(txt, /after the estimated system cost and upkeep/i);
  assert.match(txt, /One model only - not a promise/);
  assert.match(txt, /Option A \(3 kW\)/);
  assert.match(txt, /Option B \(3\.5 kW\)/);
  assert.ok(doc.lines.filter(line => line.page === 2).length >= 20, "chart must contain axes, zero baseline and two series");
});
test("a missing or malformed ten-year cashflow never creates invented financial graph values", () => {
  const doc = create({ estimate: example, input });
  assert.match(flatten(doc), /We cannot show a sound ten-year savings chart yet/);
  assert.doesNotMatch(flatten(doc), /Blue line:|Gold line:/);
});

test("battery request does not imply the ten-year solar graph includes the battery", () => {
  const series = [-4154,-3458,-2755,-2044,-1326,-601,131,871,1620,2376,3140];
  const scenario = { ...example.scenarios[1], cashflows_10_years: series.map((cumulative, year) => ({ year, cumulative })) };
  const e = { ...example, scenarios: [example.scenarios[0], scenario],
    battery: { status: "indicative_energy_comparison", usable_capacity_kwh: 10,
      incremental_annual_savings_range_aud: [110, 260] },
  };
  const txt = flatten(create({ estimate: e, input: { ...input, battery_interest: "compare" } }));
  assert.match(txt, /Solar-only chart. Battery costs and savings are not included/);
});

test("bottom-of-last-page signature uses the approved contacts and preserves the assessment link", () => {
  const doc = create({ estimate: example, input, branding: {
    logoPng: "data:image/png;base64,logo", portraitJpeg: "data:image/jpeg;base64,portrait",
  } });
  const third = doc.pages[2].map(item => item.value).join("\n");
  assert.match(third, /ENERGY WITH MARK/);
  assert.match(third, /Mark Fitzpatrick/);
  assert.match(third, /Renewable Energy Specialist/);
  assert.match(third, /0434 151 237/);
  assert.match(third, /mark@energywithmark\.com\.au/);
  assert.match(third, /energywithmark\.com\.au/);
  assert.match(third, /SOLAR.*BATTERIES.*ENERGY ADVICE/);
  assert.match(third, /GET A FREE PERSONAL BILL CHECK/);
  assert.ok(doc.links.includes("tel:+61434151237"));
  assert.ok(doc.links.includes("mailto:mark@energywithmark.com.au"));
  assert.ok(doc.links.includes("https://energywithmark.com.au/"));
  assert.ok(doc.links.some(url => url.includes("/free-assessment/")), "do not lose the primary call to action");
  const signature = doc.boxes.find(box => box.page === 3 && box.y === 245 && box.h === 33);
  assert.ok(signature && signature.y + signature.h <= 278, "signature must clear the running footer");
});
