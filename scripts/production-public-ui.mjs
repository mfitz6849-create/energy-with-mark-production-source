// Read-only real-browser Production acceptance checks for the public customer funnel.
// This script blocks ALL outgoing browser writes; it never submits an enquiry.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base="https://energywithmark.com.au";
const widths=[320,390,768,1363];
const browser=await chromium.launch({channel:"chrome",headless:true});
const results=[];
try{
 for(const width of widths){
  const ctx=await browser.newContext({viewport:{width,height:920},deviceScaleFactor:1});
  await ctx.route("**/*",async route=>{
   if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){
    return route.abort("blockedbyclient");
   }
   return route.continue();
  });
  const page=await ctx.newPage();
  for(const [path,formId] of [["/energy-check/","quick-calculator"],["/free-assessment/","enquiry-form"],["/calculator/","detailed-calculator"]]){
   const response=await page.goto(base+path,{waitUntil:"domcontentloaded",timeout:30000});
   assert.equal(response.status(),200,`HTTP ${response.status()} for ${path}`);
   await page.locator(`#${formId}`).waitFor({state:"visible",timeout:15000});
   await page.waitForTimeout(250);
   const layout=await page.evaluate(()=>{
    const doc=document.documentElement;
    const body=document.body;
    return {width:innerWidth,documentWidth:doc.scrollWidth,bodyWidth:body.scrollWidth};
   });
   const overflow=Math.max(layout.documentWidth,layout.bodyWidth)-width;
   assert.ok(overflow<=2,`${width}px ${path} horizontal overflow: ${JSON.stringify(layout)}`);
   const h1=page.locator("h1").first();
   const bounds=await h1.boundingBox();
   assert.ok(bounds&&bounds.width>0&&bounds.x>=-2&&bounds.x+bounds.width<=width+2,
     `${width}px ${path} heading clipped: ${JSON.stringify(bounds)}`);
   const submit=page.locator(`#${formId} button[type="submit"]`);
   assert.equal(await submit.isVisible(),true,`${path} submission action hidden at ${width}px`);
   assert.equal(await page.locator(`#${formId}`).evaluate(f=>f.checkValidity()),false,
     `${path} must reject missing required information`);
   await submit.click();
   assert.equal(await page.locator(`#${formId}`).evaluate(f=>f.checkValidity()),false,
     `${path} must not submit blank required inputs`);
   if(path==="/energy-check/"){
    const select=page.locator('select[name="property_type"]');
    const options=await select.locator("option").evaluateAll(ns=>ns.map(n=>n.value));
    for(const type of ["home","apartment","business","farm","community","other"]){
     assert.ok(options.includes(type),`Missing property type: ${type}`);
     await select.selectOption(type);
     assert.equal(await select.inputValue(),type);
    }
    assert.equal(await page.locator("#carry-to-enquiry").count(),1);
   }else if(path==="/free-assessment/"){
    assert.equal(await page.locator('input[name="consent"]').getAttribute("required"),"",
      "Service-response consent is not required");
    assert.equal(await page.locator('input[name="marketing_consent"]').isChecked(),false,
      "Marketing consent must be opt-in");
    assert.equal(await page.locator('input[name="marketing_consent"]').getAttribute("required"),null,
      "Marketing consent must remain optional");
   }else if(path==="/calculator/"){
    const solar=page.locator('select[name="existing_solar"]');
    const options=await solar.locator("option").evaluateAll(ns=>ns.map(n=>n.value));
    for(const v of ["no","yes","unsure"])assert.ok(options.includes(v),
      "Detailed calculator must support existing-solar uncertainty: "+v);
    assert.equal(await page.locator("#calculator-results").isHidden(),true,
      "The detailed calculator must not display a stale report before data is entered");
    const handoff=page.locator("[data-detailed-handoff]").first();
    assert.equal(await handoff.isVisible(),true,"Detailed assessment handoff must remain available");
    assert.match(await handoff.getAttribute("href"),/free-assessment/,
      "Detailed estimate should not trap the visitor in an optional calculator");
   }
   results.push({width,path,pass:true,checks:"layout,required fields,action and property/consent controls"});
   console.log("PASS "+JSON.stringify(results.at(-1)));
  }
  await ctx.close();
 }
 assert.equal(results.length,12);
 console.log("PUBLIC BROWSER ACCEPTANCE: 12 viewport/page cases passed; no customer submissions or external writes.");
}finally{
 await browser.close();
}
