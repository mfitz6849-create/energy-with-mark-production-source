import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {validateIntelligenceFinding} from "../../functions/intelligence-policy.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const read=path=>readFileSync(join(root,path),"utf8");
const guides=readdirSync(join(root,"learn"),{withFileTypes:true})
 .filter(x=>x.isDirectory()&&existsSync(join(root,"learn",x.name,"index.html")))
 .map(x=>"learn/"+x.name+"/index.html");

test("all public guides clearly offer national advice without erasing local programme scope",()=>{
 assert.ok(guides.length>=55,"Expected all previously published guides");
 for(const path of guides){
  const html=read(path);
  assert.equal((html.match(/class="ewm-australia-wide-note"/g)||[]).length,1,path);
  assert.match(html,/property owners in every Australian state and territory|property owners in every other Australian state and territory/,path);
  assert.match(html,/regional and remote/,path);
  assert.ok(html.indexOf("ewm-australia-wide-note")<html.indexOf("<h1"),path+" scope should be visible early");
  assert.match(html,/<link rel="canonical" href="https:\/\/energywithmark\.com\.au\/learn\//,path);
 }
 for(const slug of ["solar-battery-rebates-vic-nsw","compare-electricity-plans-vic-nsw"]){
  const html=read("learn/"+slug+"/index.html");
  assert.match(html,/This guide covers Victoria and NSW/);
  assert.match(html,/Ask Mark to check the rules for your location/);
 }
});
test("public customer journeys and business overview clearly state all-Australia coverage",()=>{
 for(const path of ["index.html","about/index.html","how-it-works/index.html",
  "free-assessment/index.html","energy-check/index.html","learn/index.html",
  "crm/business/index.html","crm/today/index.html","crm/acquisition/index.html",
  "crm/agents/index.html","crm/performance/index.html","crm/library/index.html"]){
  assert.match(read(path),/every Australian state and territory|all Australian states and territories|across Australia|anywhere in Australia|every state and territory/,path);
 }
 assert.match(read("site.css"),/\.ewm-australia-wide-note\{/);
 assert.match(read("site.css"),/color:#fff!important/);
});
test("contact and quick-check frontend retain all eight state and territory options",()=>{
 const app=read("site.js");
 for(const state of ["ACT","NSW","NT","QLD","SA","TAS","VIC","WA"])
  assert.match(app,new RegExp('"'+state+'", "'+state+'"'),state);
});
test("intelligence accepts every state and territory; rejects invented locations",()=>{
 const sample={
  title:"A verified and relevant state energy update",
  summary:"A sample research description of an official state energy programme, checked against the actual source before use.",
  source_excerpt:"Read the current eligibility and official programme conditions",
  source_url:"https://www.energy.gov.au/business/grants-and-funding",
  category:"grant",sector:"business",applicability:"Current eligibility to be checked"
 };
 for(const jurisdiction of ["Australia","National","New South Wales","Victoria",
  "Queensland","Western Australia","South Australia","Tasmania",
  "Northern Territory","Australian Capital Territory"])
  assert.equal(validateIntelligenceFinding({...sample,jurisdiction}).ok,true,jurisdiction);
 assert.equal(validateIntelligenceFinding({...sample,jurisdiction:"Mars"}).ok,false);
});
