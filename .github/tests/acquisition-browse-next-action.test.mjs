import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const js=readFileSync(new URL("../../crm/acquisition/full-review-queue.mjs",import.meta.url),"utf8");

class Element {
 constructor(tag="div"){this.tagName=tag.toUpperCase();this.children=[];this.events={};this.attrs={};this.className="";this.hidden=false;this.textContent="";this.disabled=false;this.classList={add:name=>{this.className+=" "+name;},remove:name=>{this.className=this.className.split(" ").filter(x=>x!==name).join(" ");}};}
 get firstChild(){return this.children[0]||null;}
 append(...children){this.children.push(...children);}
 insertBefore(node,sibling){const i=this.children.indexOf(sibling);if(i<0)this.children.push(node);else this.children.splice(i,0,node);}
 replaceChildren(...children){this.children=[...children];}
 addEventListener(name,fn){this.events[name]=fn;}
 setAttribute(key,value){this.attrs[key]=value;}
 scrollIntoView(){this.scrolled=true;}
 querySelectorAll(selector){
  const out=[];
  const visit=e=>{for(const c of e.children||[]){if(selector.startsWith(".")&&String(c.className||"").split(" ").includes(selector.slice(1)))out.push(c);visit(c);}};
  visit(this);return out;
 }
}
const keys=["acq-full-queue","acq-queue-stage","acq-queue-search","acq-queue-filter",
 "acq-queue-items","acq-queue-status","acq-queue-previous","acq-queue-next",
 "acq-queue-position","acq-queue-refresh"];
test("Browse review action opens Riviera Bakery details within the visible card, one job at a time",async()=>{
 const registry=Object.fromEntries(keys.map(k=>[k,new Element()]));
 registry["acq-queue-stage"].value="basis_recorded";
 registry["acq-queue-search"].value="Riviera Bakery";
 const events=[];
 const Riviera={id:"90d3241c-5ee5-4b2c-93f0-a30a21767a12",organization_name:"Riviera Bakery",
  sector:"business",state:"SA",verified_facts:"Riviera Bakery makes wholesale bread, rolls and pizza dough at its Torrensville premises.",
  contact_email:"office@riviera.example",contact_role:"business enquiries",
  source_checked_at:"2026-11-05T00:00:00Z",contact_basis:"verified_business_relevance",
  contact_suppressed:0,status:"researched",source_url:"https://example.org.au/"};
 const Other={...Riviera,id:"a156ba8a-270f-4942-b69c-ea9a2d8e53fc",organization_name:"Another Bakery"};
 const document={getElementById:key=>registry[key]||null,querySelector:()=>null,createElement:tag=>new Element(tag),
  addEventListener:(name,fn)=>events.push({name,fn})};
 const data={ok:true,view:"research_queue",automatic_send:false,legal_send_clearance_verified:false,
  page_limit:50,stage:"basis_recorded",q:"Riviera Bakery",items:[Riviera,Other],matching_total:2,next_after:null};
 let fetched=0;
 const fetch=async()=>{fetched++;return {ok:true,status:200,redirected:false,headers:{get:()=>"application/json"},json:async()=>data};};
 runInNewContext(js,{document,fetch,URL,location:{origin:"https://energywithmark.com.au",hash:"#view=browse"},console});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(fetched,1);
 const cards=registry["acq-queue-items"].children;
 assert.equal(cards.length,2);
 const first=cards[0],second=cards[1];
 const firstButton=first.children[3].children[0];
 const firstDetails=first.children[4];
 assert.equal(firstButton.textContent,"Open business record");
 assert.equal(firstDetails.hidden,true);
 firstButton.events.click();
 assert.equal(firstDetails.hidden,false);
 assert.equal(second.hidden,true);
 assert.equal(registry["acq-queue-filter"].hidden,true);
 assert.equal(firstButton.attrs["aria-expanded"],"true");
 const flattened=element=>String(element.textContent||"")+" "+(element.children||[]).map(flattened).join(" ");
 assert.match(flattened(firstDetails),/Riviera Bakery/);
 assert.match(flattened(firstDetails),/Torrensville premises/);
 assert.match(flattened(firstDetails),/What happens next/);
 assert.match(flattened(firstDetails),/ChatGPT should finish the personal email/);
 assert.equal(firstDetails.scrolled,true);
 const secondButton=second.children[3].children[0],secondDetails=second.children[4];
 firstDetails.children[0].events.click();
 assert.equal(firstDetails.hidden,true);
 assert.equal(second.hidden,false);
 secondButton.events.click();
 assert.equal(firstDetails.hidden,true);
 assert.equal(secondDetails.hidden,false);
 assert.equal(firstButton.attrs["aria-expanded"],"false");
 assert.equal(secondButton.attrs["aria-expanded"],"true");
 secondButton.events.click();
 assert.equal(secondDetails.hidden,true);
 assert.equal(events.filter(x=>x.name==="ewm:acquisition-queue-select").length,0);
});
test("Review button does not rely on hidden growth guide and never sends",()=>{
 assert.match(js,/function recordDetail\(p\)/);
 assert.match(js,/list\.classList\.add\("acq-queue-single"\)/);
 assert.match(js,/Back to research results/);
 assert.doesNotMatch(js,/dispatchEvent\(new CustomEvent\("ewm:acquisition-queue-select"/);
 assert.doesNotMatch(js,/fetch\([^\n]*method:\s*"POST"/);
});
