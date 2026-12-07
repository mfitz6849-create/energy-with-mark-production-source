// Isolated one-job owner booking UI test, with an in-memory mock. Never contacts Production.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {chromium} from "playwright";
const id="11111111-2222-4333-8444-555555555555";
const start="2026-11-10T02:00:00.000Z";
const html="<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"+
 "<style>*{box-sizing:border-box}body{font:16px system-ui;max-width:650px;margin:20px auto;padding:15px}"+
 "form{display:grid;gap:12px}select,button,label{display:block;width:100%;padding:8px}"+
 "button{background:#146b50;color:#fff;padding:14px;border:0;border-radius:8px}</style></head>"+
 "<body><h1>Book one customer consultation</h1><main id='host'></main><section id='actions'></section>"+
 "<p id='status'></p><script type='module' src='/fixture.mjs'></script></body></html>";
const fixture=[
 "import {renderConsultationJob} from '/crm/work/consultation.mjs';",
 "const id='11111111-2222-4333-8444-555555555555';",
 "const start='2026-11-10T02:00:00.000Z';",
 "const blocked=new URLSearchParams(location.search).get('scenario')==='blocked';",
 "window.__writes=0;window.__lastPayload=null;",
 "const request=async(url,options={})=>{",
 " if(options.method==='POST'){window.__writes++;window.__lastPayload=JSON.parse(options.body);",
 " return {ok:true,status:'confirmed',enquiry_id:id,start,event_id:'fake-event',verified:true,today_reconciled:true,customer_notified:false};}",
 " if(blocked)return {ok:true,enquiry_id:id,reference:'EWM-AUDIT-TEST-001',can_book:false,",
 " slots:[],reason:'Internal test enquiry: no customer appointments may be created.',booking:null};",
 " if(window.__writes)return {ok:true,enquiry_id:id,reference:'EWM-REAL-CASE',can_book:false,slots:[],",
 " booking:{verified:true,event_id:'fake-event',start}};",
 " return {ok:true,enquiry_id:id,reference:'EWM-REAL-CASE',can_book:true,",
 " slots:[{slot_id:start,start,end:'2026-11-10T02:45:00.000Z'}],booking:null};",
 "};",
 "const finish=message=>{document.querySelector('#host').textContent=message;",
 " document.querySelector('#actions').replaceChildren();};",
 "await renderConsultationJob({origin:{id}},{host:document.querySelector('#host'),",
 "actionArea:document.querySelector('#actions'),request,finish,",
 "feedback:message=>document.querySelector('#status').textContent=message});"
].join("\n");
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,"http://localhost").pathname;
 if(pathname==="/crm/work/consultation.mjs"){
  const source=await readFile(join(process.cwd(),"crm/work/consultation.mjs"));
  res.writeHead(200,{"content-type":"text/javascript"});res.end(source);
 }else if(pathname==="/fixture.mjs"){
  res.writeHead(200,{"content-type":"text/javascript"});res.end(fixture);
 }else if(pathname==="/"){
  res.writeHead(200,{"content-type":"text/html"});res.end(html);
 }else{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const port=server.address().port;
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 for(const width of [320,390,1363]){
  const context=await browser.newContext({viewport:{width,height:950}});
  const page=await context.newPage();
  await page.goto("http://127.0.0.1:"+port+"/?scenario=ready");
  const submit=page.getByRole("button",{name:"Book this confirmed consultation"});
  await submit.waitFor({state:"visible",timeout:15000});
  const size=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(size.scroll<=width+2,"Owner booking page overflow: "+JSON.stringify(size));
  assert.equal(await page.evaluate(()=>window.__writes),0,"Opening a job must not book");
  await page.locator("select").selectOption(start);
  const boxes=page.locator('input[type="checkbox"]');
  await boxes.nth(0).check();await boxes.nth(1).check();
  await submit.click();
  await page.getByText("Today now shows Prepare confirmed consultation brief",{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>window.__writes),1);
  const payload=await page.evaluate(()=>window.__lastPayload);
  assert.equal(payload.owner_confirmed_customer_agreement,true);
  assert.equal(payload.owner_acknowledges_no_invitation,true);
  console.log("PASS isolated owner confirmation at "+width+"px");
  await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:950}});
 const page=await context.newPage();
 await page.goto("http://127.0.0.1:"+port+"/?scenario=blocked");
 await page.getByText("Internal test enquiry",{exact:false}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Book this confirmed consultation"}).count(),0);
 assert.equal(await page.evaluate(()=>window.__writes),0);
 console.log("PASS synthetic enquiry booking disabled");
 await context.close();
 console.log("ISOLATED CONSULTATION UI: 4/4 PASS. Real CRM booking remains unverified.");
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
