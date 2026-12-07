// Source-backed controlled Production browser check for one anonymous bill estimate.
// Synthetic values only: NO name, customer, enquiry, contact, payments or uploads.
// Only /api/detailed-estimate is allowed as a browser POST; all other writes abort.
import assert from "node:assert/strict";
import {readFile,stat,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {chromium} from "playwright";
const browser=await chromium.launch({channel:"chrome",headless:true});
const dir=await mkdtemp(join(tmpdir(),"ewm-report-"));
try{
 const ctx=await browser.newContext({viewport:{width:1363,height:920},acceptDownloads:true});
 const blocked=[];
 await ctx.route("**/*",async route=>{
   const request=route.request();
   if(["GET","HEAD","OPTIONS"].includes(request.method()))return route.continue();
   const url=new URL(request.url());
   if(request.method()==="POST"&&url.origin==="https://energywithmark.com.au"&&
      url.pathname==="/api/detailed-estimate")return route.continue();
   blocked.push({method:request.method(),path:url.pathname});
   return route.abort("blockedbyclient");
 });
 const page=await ctx.newPage();
 const response=await page.goto("https://energywithmark.com.au/calculator/",{
   waitUntil:"domcontentloaded",timeout:30000
 });
 assert.equal(response.status(),200);
 const form=page.locator("#detailed-calculator");
 await form.waitFor({state:"visible"});
 await form.locator('select[name="property_type"]').selectOption("home");
 await form.locator('input[name="postcode"]').fill("3000");
 await form.locator('select[name="usage_timing"]').selectOption("mixed");
 await form.locator('input[name="bill_total"]').fill("171.60");
 await form.locator('input[name="bill_days"]').fill("30");
 await form.locator('input[name="kwh_period"]').fill("420");
 await form.locator('select[name="tariff_type"]').selectOption("flat");
 await form.locator('input[name="daily_supply_charge"]').fill("1.10");
 await form.locator('input[name="flat_rate"]').fill("0.33");
 await form.locator('select[name="existing_solar"]').selectOption("no");
 await form.locator('select[name="battery_status"]').selectOption("no");
 await form.locator('select[name="battery_interest"]').selectOption("no");
 assert.equal(await form.evaluate(f=>f.checkValidity()),true,
   "The exact synthetic 30-day bill cannot satisfy required calculator fields.");
 await form.locator('button[type="submit"]').click();
 await page.locator("#calculator-report h2").first().waitFor({state:"visible",timeout:45000});
 const headline=await page.locator("#calculator-report h2").first().textContent();
 assert.match(headline,/Your bill and solar options/,
   "The source-backed synthetic bill did not produce the expected estimate: "+headline);
 const download=page.locator("#download-report");
 assert.match(await download.textContent(), /Energy Snapshot \(3-page PDF\)/, "Live page must show the customer-facing snapshot download");
 assert.equal(await download.isEnabled(),true,
   "The actual estimate was displayed, but the PDF action was disabled.");
 const [file]=await Promise.all([
  page.waitForEvent("download",{timeout:30000}),
  download.click()
 ]);
 const filename=file.suggestedFilename();
 assert.match(filename,/energy-with-mark-snapshot-.*\.pdf$/i,"Live page did not download the new customer snapshot");
 const destination=join(dir,"synthetic-detailed-estimate.pdf");
 await file.saveAs(destination);
 const info=await stat(destination);
 const bytes=await readFile(destination);
 assert.ok(info.size>4000&&info.size<5_000_000,"Unexpected generated PDF size "+info.size);
 assert.equal(bytes.subarray(0,5).toString(),"%PDF-","Generated file has no PDF header");
 const raw=bytes.toString("latin1");
 assert.match(raw.slice(-2048),/%%EOF/,"The downloaded PDF has no valid end marker");
 const pageCount=(raw.match(/\/Type\s*\/Page(?!s)\b/g)||[]).length;
 assert.equal(pageCount,3,"The live customer snapshot must contain exactly three pages");
 const embeddedImages=(raw.match(/\/Subtype\s*\/Image\b/g)||[]).length;
 assert.ok(embeddedImages>=2,"The customer PDF must contain the approved logo and owner portrait.");
 assert.match(raw,/YOUR 10-YEAR SOLAR MONEY PICTURE/,"The actual PDF is missing its ten-year financial graph heading.");
 assert.match(raw,/Blue line:/,"The actual PDF is missing its model-backed ten-year financial outcome.");
 console.log("PDF visual content present: "+JSON.stringify({embeddedImages,tenYearChart:true,portraitAndLogo:true}));
 assert.ok(!blocked.some(x=>x.path==="/api/enquiries"||x.path==="/api/bill-documents"),
  "A customer-submission route must never be called during a calculation.");
 console.log("PASS actual detailed calculator synthetic bill and report UI");
 console.log("PASS downloaded PDF: "+JSON.stringify({filename,bytes:info.size,pages:pageCount,header:"%PDF-"}));
 console.log("No customer enquiry, contact, file upload or external provider write was permitted.");
 await ctx.close();
}finally{await browser.close();await rm(dir,{recursive:true,force:true});}
