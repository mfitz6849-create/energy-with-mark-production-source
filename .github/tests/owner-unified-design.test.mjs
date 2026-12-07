import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {join,relative} from "node:path";
const root=new URL("../../",import.meta.url);
const rootDir=decodeURIComponent(root.pathname).replace(/^\/(?=[A-Za-z]:\/)/,"");
const read=f=>readFileSync(new URL("../../"+f,import.meta.url),"utf8");
const pages=[];
function visit(dir){
 for(const item of readdirSync(dir,{withFileTypes:true})){
  const p=join(dir,item.name);
  if(item.isDirectory())visit(p);
  else if(item.name==="index.html")pages.push(relative(rootDir,p).replace(/\\/g,"/"));
 }
}
visit(join(rootDir,"crm"));
test("Every live CRM page loads the same Today owner layout and navigation last",()=>{
 assert.equal(pages.length,27);
 assert.ok(pages.includes("crm/social/messenger-pilot/index.html"));
 for(const p of pages){
  const h=read(p);
  // The former Relationships workspace is intentionally a direct redirect to
  // Customers; it no longer presents a separate owner screen or navigation.
  if(p==="crm/relationships/index.html"){
   assert.match(h,/location\.replace\(safe\?/);
   assert.match(h,/\/crm\/customers\//);
   continue;
  }
  assert.equal((h.match(/\/crm\/shared\/owner-ui\.css\?v=20261109-unified2/g)||[]).length,1,p);
  assert.equal((h.match(/\/crm\/shared\/owner-ui\.js\?v=20261109-unified1/g)||[]).length,1,p);
  assert.equal((h.match(/\/crm\/owner-simple\.css\?/g)||[]).length,1,p);
  assert.match(h,/<header\b/i,p);
  assert.match(h,/<main\b/i,p);
 }
});
test("Today remains the literal design reference across the new global style",()=>{
 const css=read("crm/shared/owner-ui.css");
 const today=read("crm/owner-simple.css");
 for(const value of ["#092b3d","#14324a","#53697b","#d8e4eb","#f1f5f7","#efc46a","#123951"]){
  assert.ok(css.includes(value),value);
  assert.ok(today.includes(value),"Today baseline "+value);
 }
 assert.match(css,/max-width:970px/);
 assert.match(css,/\.ewm-task-grid\{grid-template-columns:1fr/);
 assert.match(css,/@media\(max-width:650px\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif!important/);
 assert.match(css,/main\.ewm-add-business \.field-label \.required/);
});
test("Owner navigation is one shared, non-operational script with main links and specialist links",()=>{
 const js=read("crm/shared/owner-ui.js");
 for(const route of ["/crm/today/","/crm/customers/","/crm/content-plan/","/crm/business/","/crm/acquisition/advanced/#view=browse","/crm/acquisition/add-business/","/crm/social/","/crm/communications/","/crm/system-health/"])
  assert.ok(js.includes(route),route);
 assert.match(js,/DOMContentLoaded/);
 assert.match(js,/ewm-global-header/);
 assert.match(js,/insertBefore\(header,original\)/);
 assert.match(js,/ewm-unified/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|sendEmail|approveCampaign|\.remove\(\)|\.submit\(/);
});
test("Shared script keeps original workflows and forms in place and adds one active menu",()=>{
 class E{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.className="";this.classList={add:x=>{this.className+=" "+x}};this.parentNode=null;this.textContent="";}
  append(...items){for(const e of items){e.parentNode=this;this.children.push(e);}}
  setAttribute(key,value){this.attributes[key]=value;}
  removeAttribute(key){delete this.attributes[key];}
 }
 const parent=new E("body"),old=new E("header");old.className="topbar";
 const form=new E("form"),main=new E("main");main.append(form);
 parent.append(old,main);
 parent.insertBefore=function(el,existing){const i=this.children.indexOf(existing);this.children.splice(i,0,el);el.parentNode=this;};
 const body=parent;
 const doc={body,readyState:"complete",createElement:tag=>new E(tag),
  querySelector(selector){
   if(selector===".ewm-global-header")return this.body.children.find(x=>x.className.includes("ewm-global-header"))||null;
   if(selector.includes("body > header"))return old;
   if(selector==="main")return main;
   return null;
  }};
 const source=read("crm/shared/owner-ui.js");
 const window={location:{pathname:"/crm/acquisition/advanced/",hash:"#view=browse"},listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}};
 runInNewContext(source,{document:doc,window,console});
 assert.equal(body.children.length,3);
 assert.equal(body.children[0].tagName,"HEADER");
 assert.equal(body.children[1],old);
 assert.equal(body.children[2],main);
 assert.equal(main.children[0],form);
 assert.equal(main.id,"main");
 assert.ok(body.className.includes("ewm-unified"));
 const nav=body.children[0].children[1];
 assert.equal(nav.children.length,5);
 assert.equal(nav.children[0].textContent,"Today");
 const more=nav.children[4];assert.equal(more.tagName,"DETAILS");
 const links=more.children[1].children;
 assert.equal(links.find(x=>x.textContent==="Research Records").attributes["aria-current"],"page");
 window.location.hash="#view=campaigns";window.listeners.hashchange();
 assert.equal(links.find(x=>x.textContent==="Outreach approvals").attributes["aria-current"],"page");
 assert.equal(links.find(x=>x.textContent==="Research Records").attributes["aria-current"],undefined);
 // Calling the script again must not duplicate the canonical header.
 runInNewContext(source,{document:doc,window,console});
 assert.equal(body.children.length,3);
});
