import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const page=readFileSync(new URL("../../crm/social/index.html",import.meta.url),"utf8");
const css=readFileSync(new URL("../../crm/social/social.css",import.meta.url),"utf8");
const source=readFileSync(new URL("../../crm/social/direct-work-handoff.mjs",import.meta.url),"utf8");
const js=source.replace(/^import \{buildPublicationWorkZip\} from "\.\/work-publication-zip\.mjs";\s*$/m,"");

function element(id=""){
 return {id,hidden:true,disabled:false,textContent:"",value:"",files:[],children:[],events:{},
  append(...x){this.children.push(...x)},
  replaceChildren(...x){this.children=x},
  addEventListener(k,fn){this.events[k]=fn},setAttribute(){}
 };
}
async function renderEmpty(data){
 const ids=["ewm-work-status","ewm-work-list","ewm-work-zip",
  "ewm-work-publish-controls","ewm-work-next","ewm-work-receipt-summary",
  "ewm-work-receipt-records","ewm-work-receipts-file",
  "ewm-work-receipts-upload","ewm-work-receipts-status"];
 const els=new Map(ids.map(id=>[id,element(id)]));
 const section={querySelector:selector=>els.get(selector.slice(1))};
 let requests=[];
 const doc={getElementById:id=>id==="ewm-work-publishing"?section:null,
  createElement:tag=>element(tag),body:{append(){}},addEventListener(){}};
 const context={document:doc,console,structuredClone,
  fetch:async url=>{
   requests.push(url);
   return {ok:true,redirected:false,headers:{get:()=>"application/json"},
    json:async()=>url.endsWith("social-work-receipts")?
     {ok:true,receipts:[{platform:"facebook",outcome:"scheduled",awaiting_provider_id:true,
       provider_verified:false}]}:data};
  },setTimeout(){},
  URL:{createObjectURL(){throw Error("Download attempted while empty");},revokeObjectURL(){}},
  buildPublicationWorkZip:async()=>{throw Error("ZIP should never be built when no jobs are ready");}
 };
 runInNewContext(js,context);
 await new Promise(resolve=>setImmediate(resolve));
 return {els,requests};
}
test("Zero approved posts hides ZIP and Work handoff, keeps saved scheduling receipt and shows next useful action",async()=>{
 assert.match(page,/id="ewm-work-publish-controls" hidden/);
 assert.match(page,/id="ewm-work-next" hidden/);
 assert.match(page,/id="ewm-work-receipts-return"/);
 assert.match(page,/direct-work-handoff\.mjs\?v=20261110-social-reconciliation1/);
 assert.match(css,/#ewm-work-publish-controls\[hidden\],#ewm-work-next\[hidden\]\{display:none!important\}/);
 const {els,requests}=await renderEmpty({ok:true,ready:[],work_ready:false,held:[]});
 assert.equal(els.get("ewm-work-publish-controls").hidden,true);
 assert.equal(els.get("ewm-work-next").hidden,false);
 assert.equal(els.get("ewm-work-zip").disabled,true);
 assert.match(els.get("ewm-work-status").textContent,/No approved posts are waiting/);
 assert.match(els.get("ewm-work-receipts-status").textContent,/1 Work receipt\(s\) saved/);
 assert.ok(requests.includes("/api/crm/social-work-receipts"));
});
test("API cannot mark an empty ready list as work to publish even if it erroneously says work_ready true",async()=>{
 const {els}=await renderEmpty({ok:true,ready:[],work_ready:true,held:[]});
 assert.equal(els.get("ewm-work-publish-controls").hidden,true);
 assert.equal(els.get("ewm-work-next").hidden,false);
});
test("API error leaves no unsafe action visible",async()=>{
 const {els}=await renderEmpty({ok:false,error:"CRM unavailable",ready:"invalid"});
 assert.equal(els.get("ewm-work-publish-controls").hidden,true);
 assert.equal(els.get("ewm-work-next").hidden,true);
 assert.match(els.get("ewm-work-status").textContent,/CRM unavailable/);
});
