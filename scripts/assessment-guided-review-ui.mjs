// ISOLATED local browser test of Production owner-review JS.
// Uses mock CRM responses only. Never contacts Production, sends email, or mutates customer data.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {join,extname,normalize,sep} from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";

const enquiryId="ab6c809b-877a-46af-963a-24bf9c04f6d3";
const reportId="11111111-2222-4333-8444-555555555555"; // Fake ID: isolated fixture only.
const pdf=Buffer.from("%PDF-1.4\n% Internal synthetic UI fixture\n%%EOF\n");
const sha=createHash("sha256").update(pdf).digest("hex");
const manifest={
 schema:"ewm-chatgpt-assessment-manifest/v1",synthetic_test_marker:true,
 decision_answers:{
  annual_savings:"Not established from synthetic evidence.",
  suitable_system_size:"Not established from synthetic evidence.",
  indicative_installed_cost:"Not established from synthetic evidence."
 },
 scenario_comparison:[{kind:"no_change",label:"Make no change",outcome_summary:"No calculation is warranted."}],
 assumptions:["No genuine customer bill evidence was inspected for this simulated UI test."]
};
const cases={cases:[{enquiry_id:enquiryId,reference:"EWM-F3DC2B4174",key:"handoff",label:"Brief returned"}]};
const list={reports:[{id:reportId,enquiry_id:enquiryId,status:"owner_review",sha256:sha,byte_size:pdf.length,filename:"synthetic.pdf"}]};
const detail={report:{...list.reports[0],manifest}};
const root=process.cwd(),writes=[];
let corrupted=false;
let activeCases=cases,activeList=list;
const json=(res,body)=>{
 res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
 res.end(JSON.stringify(body));
};
const server=createServer(async(req,res)=>{
 try{
  if(req.method!=="GET"&&req.method!=="HEAD"){writes.push(req.method+" "+req.url);res.writeHead(405);res.end();return;}
  const u=new URL(req.url,"http://localhost");
  if(u.pathname==="/api/crm/assessment-activation")return json(res,activeCases);
  if(u.pathname==="/api/crm/assessment-report"){
    if(u.searchParams.get("download")==="1"){
      const bytes=Buffer.from(pdf);
      if(corrupted)bytes[14]^=1;
      res.writeHead(200,{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"synthetic.pdf\"","Cache-Control":"no-store"});
      res.end(bytes);
      return;
    }
    if(u.searchParams.get("id")===reportId)return json(res,detail);
    if(u.searchParams.get("enquiry_id")===enquiryId)return json(res,activeList);
    res.writeHead(404);res.end();return;
  }
  if(u.pathname.startsWith("/api/")){res.writeHead(404);res.end("Fixture has no other API");return;}
  const pathname=u.pathname==="/crm/job/"?"/crm/job/index.html":u.pathname;
  if(!pathname.startsWith("/crm/")&&!pathname.startsWith("/assets/")){res.writeHead(404);res.end();return;}
  const normalized=normalize(pathname).replace(/^[/\\]+/,"");
  if(normalized.split(sep).includes("..")){res.writeHead(404);res.end();return;}
  const file=join(root,normalized);
  if(!file.startsWith(root+sep)){res.writeHead(404);res.end();return;}
  let data;try{data=await readFile(file);}catch{res.writeHead(404);res.end();return;}
  const type=({".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".svg":"image/svg+xml"})[extname(file)]||"application/octet-stream";
  res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});res.end(data);
 }catch(e){res.writeHead(500);res.end("Fixture failure");}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const port=server.address().port;
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 for(const width of [320,390,1363]){
  corrupted=false;
  const ctx=await browser.newContext({viewport:{width,height:900},acceptDownloads:true});
  const page=await ctx.newPage();
  await page.goto("http://127.0.0.1:"+port+"/crm/job/?enquiry="+enquiryId,{waitUntil:"domcontentloaded"});
  await page.getByText("File integrity verified", {exact:false}).waitFor({state:"visible",timeout:15000});
  assert.match(await page.locator("#title").textContent(),/Review finished assessment/);
  assert.match(await page.locator("#job-content .proof").textContent(),new RegExp(reportId));
  assert.equal(await page.getByRole("button",{name:/Approve this PDF/}).count(),0,
    "A synthetic enquiry must never display customer approval");
  assert.equal(await page.getByText("Internal test record.",{exact:false}).count(),1);
  const measured=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
  assert.ok(measured.scrollWidth<=width+2,width+"px owner review overflow: "+JSON.stringify(measured));
  const download=page.getByRole("link",{name:"Read the verified saved PDF"});
  const [file]=await Promise.all([page.waitForEvent("download"),download.click()]);
  assert.equal(file.suggestedFilename(),"synthetic.pdf");
  assert.deepEqual(writes,[],"GET-only test must not perform any CRM POST/PATCH");
  console.log("PASS isolated guided assessment owner-review UI "+width+"px, ID/status, integrity and no approval");
  await ctx.close();
 }
 corrupted=true;
 const ctx=await browser.newContext({viewport:{width:390,height:900}});
 const page=await ctx.newPage();
 await page.goto("http://127.0.0.1:"+port+"/crm/job/?enquiry="+enquiryId,{waitUntil:"domcontentloaded"});
 await page.getByText("checksum does not match",{exact:false}).waitFor({state:"visible",timeout:15000});
 assert.equal(await page.getByRole("button",{name:/Approve this PDF/}).count(),0);
 assert.equal(await page.getByRole("link",{name:"Read the verified saved PDF"}).count(),0);
 assert.deepEqual(writes,[]);
 console.log("PASS isolated corrupted assessment download fails closed without exposing approval or changing CRM");
 await ctx.close();
 const receipt={status:"sent_confirmed",sent_confirmed_at:"2026-10-30T06:00:00.000Z"};
 const simulatedRealCase={cases:[{enquiry_id:enquiryId,reference:"SIMULATED-NONPRODUCTION-CASE",key:"sent_confirmed",label:"Old CRM case stage"}]};
 for(const [name,synthetic,delivery,allowed] of [
   ["stale stage has no matching receipt",false,[],false],
   ["exact report and matching dated receipt allow next-stage link",false,[receipt],true],
   ["synthetic case cannot follow up even with a mocked receipt",true,[receipt],false]
 ]){
   activeCases=synthetic
     ?{cases:[{enquiry_id:enquiryId,reference:"EWM-F3DC2B4174",key:"sent_confirmed",label:"Synthetic status"}]}
     :simulatedRealCase;
   activeList={reports:[{...list.reports[0],status:"sent",delivery}]};
   corrupted=false;
   const ctx2=await browser.newContext({viewport:{width:390,height:900}});
   const tested=await ctx2.newPage();
   await tested.goto("http://127.0.0.1:"+port+"/crm/job/?enquiry="+enquiryId,{waitUntil:"domcontentloaded"});
   await tested.getByRole("button",{name:"Check delivery status"}).waitFor({state:"visible",timeout:15000});
   const next=tested.getByRole("link",{name:"Continue to customer follow-up"});
   assert.equal(await next.count(),allowed?1:0,name);
   if(allowed)assert.match(await tested.locator("#status").textContent(),/matching report and dated Sent-folder confirmation/);
   else assert.match(await tested.locator("#status").textContent(),/No matching Sent-folder receipt/);
   assert.deepEqual(writes,[],"One-job delivery read cannot cause any send or CRM write");
   console.log("PASS isolated guided delivery guard: "+name);
   await ctx2.close();
 }
 console.log("ISOLATED OWNER REVIEW AND FOLLOW-UP UI: 7/7 browser cases passed. DOES NOT establish real CRM report ID/status or real Sent-folder delivery.");
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
