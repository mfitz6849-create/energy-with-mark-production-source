/* One owner navigation across every CRM page. Layout only.
   Do not replace, remove, or rewrite any existing forms, records, buttons, or actions. */
(function(){
 "use strict";
 const root="/crm/";
 const primary=[
  {label:"Today",href:"/crm/today/",active:p=>p.startsWith("/crm/today/")||p==="/crm/today"},
  {label:"Customers",href:"/crm/customers/",active:p=>/^\/crm\/(?:customers|customer)(?:\/|$)/.test(p)},
  {label:"Content",href:"/crm/content-plan/",active:p=>/^\/crm\/(?:content-plan|content|publish)(?:\/|$)/.test(p)},
  {label:"My Business",href:"/crm/business/",active:p=>p.startsWith("/crm/business/")}
 ];
 const secondary=[
  {label:"Find More Customers",href:"/crm/acquisition/",active:p=>p==="/crm/acquisition/"||p==="/crm/acquisition"},
  {label:"Research Records",href:"/crm/acquisition/advanced/#view=browse",active:p=>p.startsWith("/crm/acquisition/advanced/")&&/^(?:#view=browse|#acq-full-queue|$)/.test(window.location.hash)},
  {label:"Outreach approvals",href:"/crm/acquisition/advanced/#view=campaigns",active:p=>p.startsWith("/crm/acquisition/advanced/")&&window.location.hash==="#view=campaigns"},
  {label:"Add Business",href:"/crm/acquisition/add-business/",active:p=>p.startsWith("/crm/acquisition/add-business/")},
  {label:"Social Media",href:"/crm/social/",active:p=>p.startsWith("/crm/social/")||p==="/crm/social"},
  {label:"Messages",href:"/crm/communications/",active:p=>p.startsWith("/crm/communications/")},
  {label:"Proposals",href:"/crm/proposals/",active:p=>p.startsWith("/crm/proposals/")},
  {label:"Monthly Content Calendar",href:"/crm/content-plan/",active:p=>false},
  {label:"AI Team",href:"/crm/agents/",active:p=>p.startsWith("/crm/agents/")},
  {label:"Performance",href:"/crm/performance/",active:p=>p.startsWith("/crm/performance/")},
  {label:"System Health",href:"/crm/system-health/",active:p=>p.startsWith("/crm/system-health/")},
  {label:"Guided next job",href:"/crm/work/?next=1",active:p=>p.startsWith("/crm/work/")||p.startsWith("/crm/job/")},
  {label:"Calendar connection",href:"/crm/calendar-setup/",active:p=>p.startsWith("/crm/calendar-setup/")},
  {label:"Other specialist tools",href:"/crm/?view=details",active:p=>false}
 ];
 function link(record,p){
  const a=document.createElement("a");
  a.href=record.href;a.textContent=record.label;
  if(record.active(p))a.setAttribute("aria-current","page");
  return a;
 }
 function apply(){
  if(document.querySelector(".ewm-global-header"))return;
  const original=document.querySelector("body > header.topbar, body > header.top");
  if(!original)return;
  const p=window.location.pathname;
  const header=document.createElement("header");
  header.className="top ewm-global-header";
  header.setAttribute("aria-label","Energy With Mark owner navigation");
  const brand=document.createElement("strong");
  brand.textContent="Energy With Mark";
  const nav=document.createElement("nav");
  nav.className="main-links";nav.setAttribute("aria-label","Main sections");
  for(const item of primary)nav.append(link(item,p));
  const menu=document.createElement("details");
  menu.className="nav-more";
  const summary=document.createElement("summary");
  summary.textContent="More";
  const updateMenu=()=>{
   summary.className=secondary.some(item=>item.active(p))?"ewm-current-section":"";
   for(const [index,item] of secondary.entries()){
    const a=items.children[index];if(!a)continue;
    if(item.active(p))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
   }
  };
  const items=document.createElement("div");
  items.className="ewm-more-links";
  for(const item of secondary)items.append(link(item,p));
  menu.append(summary,items);nav.append(menu);
  updateMenu();
  if(typeof window.addEventListener==="function")window.addEventListener("hashchange",updateMenu);
  header.append(brand,nav);
  original.parentNode.insertBefore(header,original);
  const main=document.querySelector("main");
  if(main){main.classList.add("ewm-unified-main");if(!main.id)main.id="main";}
  document.body.classList.add("ewm-unified");
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",apply,{once:true});
 else apply();
})();
