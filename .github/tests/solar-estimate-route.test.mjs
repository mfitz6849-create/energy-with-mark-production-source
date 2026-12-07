import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("non-home property guidance uses the selected sector and returns before PVGIS", async () => {
  const source = await readFile(new URL("../../functions/api/solar-estimate.ts", import.meta.url), "utf8");
  const propertyGuard = source.indexOf('if (input.property_type !== "home")');
  const lowBillGuard = source.indexOf("const lowBillMessage = lowBillLimitMessage(input);");
  const pvgisRequest = source.indexOf("await fetchSolarResource(request", lowBillGuard);
  assert.ok(propertyGuard >= 0, "all non-home property paths should have an explicit early guard");
  assert.ok(lowBillGuard >= 0, "low-bill path should use the shared model guard");
  assert.ok(pvgisRequest > lowBillGuard, "low-bill guard must precede PVGIS");
  assert.ok(propertyGuard < pvgisRequest, "property guard must precede PVGIS");
  assert.ok(source.slice(propertyGuard, pvgisRequest).includes("return json(limited(nonHomePropertyLimitMessage(input)!, input))"));
});


test("non-home cases receive sector guidance before any home-only existing-solar data requirements", async () => {
  const route = await readFile(new URL("../../functions/api/solar-estimate.ts", import.meta.url), "utf8");
  const propertyGuard = route.indexOf('if (input.property_type !== "home")');
  const unsureGuard = route.indexOf('if (input.existing_solar === "unsure")');
  const readingsGuard = route.indexOf('if (input.existing_solar === "yes" && (input.existing_pv_size_kw');
  assert.ok(propertyGuard >= 0 && propertyGuard < unsureGuard && unsureGuard < readingsGuard,
    "universal non-home guidance must not require residential solar-status or inverter readings");
  const site = await readFile(new URL("../../site.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../../energy-check/index.html", import.meta.url), "utf8");
  assert.match(site,/existingSolarSelect\?\.value === "yes" && propertyTypeSelect\?\.value === "home"/);
  assert.match(site,/input\.disabled = !show/);
  assert.match(site,/propertyTypeSelect\?\.addEventListener\("change", updateExistingSolarFields\)/);
  assert.match(html,/\/site\.js\?v=20261031-assessment-v12/);
  assert.match(html,/For other sites, I.ll explain what we need to check next/);
});
