import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";

const script=await readFile(new URL("../../public-analytics.js",import.meta.url),"utf8");
const privacy=await readFile(new URL("../../privacy/index.html",import.meta.url),"utf8");

function load({path="/",search="",referrer="",choice="yes",gpc=false}={}){
 const elements=[],settings=new Map(choice===null?[]:[["ewm-public-analytics-choice-v1",choice]]);
 const appended=[],reloads={count:0};
 function element(tag){
  const e={tag,children:[],handlers:{},style:{},
   append(...items){this.children.push(...items)},
   appendChild(x){this.children.push(x);return x},
   setAttribute(name,value){this[name]=value},
   addEventListener(type,handler){this.handlers[type]=handler},
   remove(){this.removed=true}
  };
  elements.push(e);return e;
 }
 const footer=element("footer");
 const document={
  title:"Energy With Mark",referrer,
  handlers:{},
  addEventListener(type,handler){this.handlers[type]=handler},
  head:{appendChild:e=>appended.push(e)},
  body:{appendChild:e=>appended.push(e)},
  createElement:element,
  createTextNode:text=>({text}),
  querySelector:selector=>selector===".ewm-footer-legal, footer"?footer:null
 };
 const location={
  origin:"https://energywithmark.com.au",pathname:path,protocol:"https:",search,
  reload:()=>{reloads.count++}
 };
 const window={};
 vm.runInNewContext(script,{
  document,location,window,navigator:{globalPrivacyControl:gpc},
  localStorage:{getItem:key=>settings.get(key)||null,setItem:(key,value)=>settings.set(key,value)},
  URL,URLSearchParams,Date,Object,Set,encodeURIComponent
 });
 const args=()=>Array.from(window.dataLayer||[],a=>Array.from(a));
 return {document,location,window,appended,elements,settings,reloads,args};
}

test("consented GA4 sends only the public path, safe UTM campaign and referring origin",()=>{
 const app=load({
  search:"?utm_source=facebook&utm_medium=social&utm_campaign=nov_launch&reference=SECRET&email=private%40mail.com",
  referrer:"https://m.facebook.com/story.php?private=SECRET"
 });
 const config=app.args().find(x=>x[0]==="config");
 assert.equal(config[1],"G-22EYYXBP2S");
 assert.equal(config[2].page_location,
  "https://energywithmark.com.au/?utm_source=facebook&utm_medium=social&utm_campaign=nov_launch");
 assert.equal(config[2].page_referrer,"https://m.facebook.com/");
 assert.equal(config[2].send_page_view,false);
 assert.equal(app.args().filter(x=>x[0]==="event"&&x[1]==="page_view").length,1);
 assert.ok(app.appended.some(x=>x.tag==="script"&&x.src.includes("gtag/js?id=G-22EYYXBP2S")));
 assert.doesNotMatch(JSON.stringify(app.args()),/SECRET|private%40|private@mail/);
 app.window.EWMAnalytics.trackEnquiryCreated();
 const lead=app.args().find(x=>x[0]==="event"&&x[1]==="generate_lead");
 assert.equal(lead[2].method,"website_form");
 assert.equal(lead[2].page_referrer,"https://m.facebook.com/");
});

test("arbitrary URL params, personal-looking campaign values and http referrers never reach GA4",()=>{
 const app=load({path:"/energy-check/",search:"?utm_source=jane%40example.com&utm_medium=email&utm_campaign=campaign_26&postcode=3000&reference=SECRET",referrer:"http://example.org/secret"});
 const config=app.args().find(x=>x[0]==="config");
 assert.equal(config[2].page_location,"https://energywithmark.com.au/energy-check/?utm_medium=email&utm_campaign=campaign_26");
 assert.equal(config[2].page_referrer,"");
 assert.doesNotMatch(JSON.stringify(app.args()),/jane|SECRET|3000/);
});

test("consent refusal disables further lead tracking and reloads the current document",()=>{
 const app=load();
 const manage=app.elements.find(x=>x.textContent==="Analytics choices");
 assert.ok(manage?.handlers.click);
 manage.handlers.click();
 const reject=app.elements.find(x=>x.textContent==="No thanks");
 assert.ok(reject?.handlers.click);
 reject.handlers.click();
 assert.equal(app.settings.get("ewm-public-analytics-choice-v1"),"no");
 assert.equal(app.reloads.count,1);
 assert.ok(app.args().some(x=>x[0]==="consent"&&x[1]==="update"&&x[2].analytics_storage==="denied"));
 app.window.EWMAnalytics.trackEnquiryCreated();
 assert.equal(app.args().filter(x=>x[0]==="event"&&x[1]==="generate_lead").length,0);
 const next=load({choice:"no"});
 assert.equal(next.args().length,0);
 assert.equal(next.appended.filter(x=>x.tag==="script").length,0);
});

test("no consent, global privacy signal and CRM paths never install the GA4 tag",()=>{
 for(const options of [{choice:null},{gpc:true},{path:"/crm/"},{path:"/bill-upload/"},{path:"/progress/"}]){
  const app=load(options);
  assert.equal(app.appended.filter(x=>x.tag==="script").length,0);
  assert.equal(app.args().length,0);
 }
});

test("privacy notice accurately describes optional, limited analytics traffic attribution",()=>{
 assert.match(privacy,/Optional website analytics/);
 assert.match(privacy,/safe general campaign labels/);
 assert.match(privacy,/We do not send arbitrary page query details/);
 assert.match(privacy,/Analytics is off until you choose Yes/);
});

test("consented Google Search referrals retain the search origin, not query details",()=>{
 const app=load({path:"/free-assessment/",referrer:"https://www.google.com.au/search?q=private-search"});
 const config=app.args().find(x=>x[0]==="config");
 assert.equal(config[2].page_referrer,"https://www.google.com.au/");
 assert.equal(config[2].page_location,"https://energywithmark.com.au/free-assessment/");
 assert.doesNotMatch(JSON.stringify(app.args()),/private-search/);
 const refused=load({path:"/free-assessment/",referrer:"https://www.google.com.au/",choice:"no"});
 assert.equal(refused.args().length,0);
});
