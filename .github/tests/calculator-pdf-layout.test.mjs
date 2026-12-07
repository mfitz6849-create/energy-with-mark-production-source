import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../../assets/calculator-pdf-tables.js", import.meta.url), "utf8");
const calculatorSource = await readFile(new URL("../../calculator.js", import.meta.url), "utf8");
const sandbox = {};
vm.runInNewContext(source, sandbox, { filename: "calculator-pdf-tables.js" });

function fakeDoc() {
  const state = { fontSize: 7, page: 1, rects: [], lines: [], texts: [] };
  return {
    state,
    setFont() {}, setFontSize(size) { state.fontSize = Number(size); }, setTextColor() {}, setFillColor() {}, setDrawColor() {},
    rect(x, y, width, height, style) { state.rects.push({ page: state.page, x, y, width, height, style }); },
    line(x1, y1, x2, y2) { state.lines.push({ page: state.page, x1, y1, x2, y2 }); },
    text(lines, x, y) { state.texts.push({ page: state.page, text: Array.isArray(lines) ? lines.join("\n") : String(lines), x, y }); },
    addPage() { state.page += 1; },
    getNumberOfPages() { return state.page; },
    splitTextToSize(value, width) {
      const text = String(value);
      const capacity = Math.max(1, Math.floor(Number(width) / Math.max(0.3, state.fontSize * 0.16)));
      const lines = [];
      for (let offset = 0; offset < text.length; offset += capacity) lines.push(text.slice(offset, offset + capacity));
      return lines.length ? lines : [""];
    },
  };
}

test("wide source columns are scaled to the printable page width", () => {
  const doc = fakeDoc();
  const render = sandbox.EWMPdfTables.createRenderer(doc, { pageWidth: 210, margin: 16, maxY: 268 });
  render(16, 66, [30, 42, 42, 40, 46], ["Solar option", "Tariff growth", "Self use", "Maintenance", "Feed in"], [["A", "1 / 2 / 3", "4 / 5 / 6", "7 / 8 / 9", "10 / 11 / 12"]], 13, 7);
  const header = doc.state.rects.find((rect) => rect.style === "F");
  assert.ok(header.x + header.width <= 194.001, `table ends at ${header.x + header.width} mm`);
});

test("wrapped cell text is not truncated to a fixed number of lines", () => {
  const doc = fakeDoc();
  const render = sandbox.EWMPdfTables.createRenderer(doc, { pageWidth: 210, margin: 16, maxY: 268 });
  const longValue = "Every line in this full report value must be retained even when it wraps across more than three lines on a narrow table column.";
  render(16, 66, [28, 35], ["Type", "Complete detail"], [["Note", longValue]], 8, 7);
  const rendered = doc.state.texts.map((item) => item.text).join(" ");
  assert.ok(rendered.replace(/\s/g, "").includes(longValue.replace(/\s/g, "")), "all report text survives line wrapping");
  const valueText = doc.state.texts.find((item) => item.x > 30 && item.y > 76)?.text ?? "";
  assert.ok(valueText.split("\n").length > 3, "long cells are allowed more than three wrapped lines");
});

test("tables repeat their headers after a page break and keep rows inside the page body", () => {
  const doc = fakeDoc();
  let continued = 0;
  const render = sandbox.EWMPdfTables.createRenderer(doc, { pageWidth: 210, margin: 16, maxY: 120 });
  render(16, 85, [40, 40], ["Year", "Cash outcome"], [["Year 0", "$12,000"], ["Year 1", "$1,200"], ["Year 2", "$1,300"]], 14, 8, {
    continuationY: 66,
    onPageBreak: () => { continued += 1; },
  });
  const headers = doc.state.texts.filter((item) => item.text === "Year");
  assert.ok(doc.state.page > 1, "the table continues on another page");
  assert.equal(continued, doc.state.page - 1);
  assert.equal(headers.length, doc.state.page, "each page has a table header");
  assert.ok(doc.state.rects.every((rect) => rect.y + rect.height <= 120.001), "no table row crosses the page body limit");
});

test("the comparison-page decision note stays out of the running footer", () => {
  const pageOneStart = calculatorSource.indexOf("// Page 1: customer-friendly headline answers and boundaries.");
  const pageTwoStart = calculatorSource.indexOf("// Page 2: the exact input snapshot and baseline reconciliation.");
  const pageThreeStart = calculatorSource.indexOf("// Page 3: structured comparison of no change and two solar alternatives.");
  const pageFourStart = calculatorSource.indexOf("// Page 4: explain how generation, self-use and exports affect value.");
  assert.ok(pageOneStart >= 0 && pageTwoStart > pageOneStart && pageThreeStart > pageTwoStart && pageFourStart > pageThreeStart);
  const pageOne = calculatorSource.slice(pageOneStart, pageTwoStart);
  const pageThree = calculatorSource.slice(pageThreeStart, pageFourStart);
  assert.match(pageOne, /decisionY \+ decisionHeight > 274/);
  assert.match(pageOne, /A smaller option, a tariff review, waiting or making no change can be sensible/);
  assert.doesNotMatch(pageThree, /roundedRect\(margin, optionY \+ 7/);
});

test("the final next-step heading moves with its complete copy when space is short", () => {
  const start = calculatorSource.indexOf("const nextStepText =");
  const end = calculatorSource.indexOf("// Brand-consistent running footer and page numbers.", start);
  assert.ok(start >= 0 && end > start);
  const block = calculatorSource.slice(start, end);
  assert.match(block, /nextStepBlockHeight/);
  assert.match(block, /finalY \+ nextStepBlockHeight > 268/);
  assert.match(block, /pageHeader\("07 - Official support pathways \(continued\)", "A practical next step"/);
  assert.match(block, /writeDisclosureParagraph\(nextStepText/);
});

