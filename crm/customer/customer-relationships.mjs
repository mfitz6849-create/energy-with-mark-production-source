// The customer record owns verified relationships, unverified owner discoveries and
// focused specialist actions. No network action changes contact consent or sends mail.
const $=id=>document.getElementById(id);
const make=(tag,content,cls)=>{
 const n=document.createElement(tag);
 if(content!==undefined)n.textContent=String(content);
 if(cls)n.className=cls;
 return n;
};
let current=null,active=null,customerId=null,busy=false,refreshCustomer=null,loadSeq=0;
const types={contact:["Add a contact","Enter the details you know. Only an exact match to an existing person can be linked; otherwise the information is saved for checking."],
 property:["Add a property","Save the actual property address. The system links only a confidently matched existing location; uncertain details remain visible for review."],
 project:["New project for this customer","A separate opportunity keeps earlier projects and their history intact. Nothing is sent to the customer."],
 edit:["Edit customer details","Update the customer name or type without changing their contacts, permissions or opportunities."],
 "link-contact":["Link an existing person","Use this only when you know that this existing contact belongs to the selected customer. Changing the primary contact affects customer relationships."],
 "link-property":["Link an existing property","Use this only when you have confirmed the property belongs to this customer."],
 "unlink-contact":["Correct a contact link","This disconnects a wrongly linked person but never deletes the person or bypasses contact restrictions. Links used by projects are protected."],
 "unlink-property":["Correct a property link","This disconnects a wrongly linked location without deleting it. Properties referenced by projects are protected."]};
const body=(tag,name,detail)=>{
 const row=make("article",undefined,"customer-rel-item"),inner=make("div");
 inner.append(make("strong",name),make("small",detail||"No extra information recorded"));
 row.append(inner);return row;
};
function section(id,heading,rows){
 const root=$(id);if(!root)return;
 root.replaceChildren();
 const box=make("section",undefined,"customer-rel-section");
 box.append(make("h3",heading));
 if(!rows.length)box.append(make("p","None linked yet.","muted"));
 for(const row of rows)box.append(row);
 root.append(box);
}
const propertyText=p=>[p.property_name,p.address_line,p.suburb,p.state,p.postcode].filter(Boolean).join(", ");
const pickOptions=(select,rows,label)=>{
 select.replaceChildren(new Option("Choose a verified existing record",""));
 for(const record of rows)select.add(new Option(label(record),record.id));
};
function buildOverview(data){
 current=data;
 const contacts=(data.contacts||[]).map(p=>{
  const row=body("article",p.full_name+(p.is_primary?" · Primary":""),[p.role?.replaceAll("_"," "),p.email,p.phone].filter(Boolean).join(" · "));
  if(Number(p.do_not_contact)===1)row.append(make("span","Do not contact","customer-rel-flag"));
  return row;
 });
 section("customer-relationship-contacts","People and contacts ("+contacts.length+")",contacts);
 const properties=(data.properties||[]).map(p=>body("article",propertyText(p),
  [p.relationship?.replaceAll("_"," "),p.is_primary?"Primary service location":""].filter(Boolean).join(" · ")));
 section("customer-relationship-properties","Properties and locations ("+properties.length+")",properties);
 const opps=(data.opportunities||[]).map(o=>body("article",o.interest,
  [o.stage?.replaceAll("_"," "),o.next_action?"Next: "+o.next_action:""].filter(Boolean).join(" · ")));
 section("customer-relationship-opportunities","Projects and opportunities ("+opps.length+")",opps);
 const pending=[];
 for(const row of data.pending_details||[]){
  let info;try{info=JSON.parse(row.details_json||"{}");}catch{continue;}
  if(info.record_kind==="unverified_contact_detail"){
   // A later verified exact contact supersedes its earlier owner-supplied clue.
   if(info.email&&(data.contacts||[]).some(p=>
    String(p.email||"").toLowerCase()===String(info.email).toLowerCase()&&
    String(p.full_name||"").toLowerCase()===String(info.name||"").toLowerCase()))continue;
   pending.push({title:info.name,details:[info.email,info.phone,info.role?.replaceAll("_"," ")].filter(Boolean).join(" · ")});
  }else if(info.record_kind==="unverified_property_detail"){
   if((data.properties||[]).some(p=>
    String(p.address_line||"").trim().toLowerCase()===String(info.address_line||"").trim().toLowerCase()&&
    String(p.suburb||"").trim().toLowerCase()===String(info.suburb||"").trim().toLowerCase()&&
    p.state===info.state&&p.postcode===info.postcode))continue;
   pending.push({title:info.property_name||info.address_line,details:[info.address_line,info.suburb,info.state,info.postcode].filter(Boolean).join(", ")});
  }
 }
 const root=$("customer-relationship-pending");
 root.replaceChildren();
 if(pending.length){
  const box=make("section",undefined,"customer-rel-section");
  box.append(make("h3","Saved details awaiting verification ("+pending.length+")"),
   make("p","These notes belong to this customer but are not yet verified links. They do not grant communication permission.","muted"));
  for(const entry of pending){
   const p=make("div",undefined,"customer-rel-pending");p.append(make("strong",entry.title),make("small",entry.details));box.append(p);
  }
  root.append(box);
 }
 const propertySelect=$("customer-rel-project-property");
 propertySelect.replaceChildren(new Option("No property chosen",""));
 for(const p of data.properties||[])propertySelect.add(new Option(propertyText(p),p.id));
 pickOptions($("customer-rel-unlink-contact"),data.contacts||[],p=>[p.full_name,p.email].filter(Boolean).join(" · "));
 pickOptions($("customer-rel-unlink-property"),data.properties||[],p=>propertyText(p));
 const edit=$("customer-rel-edit-form");
 edit.elements.namedItem("display_name").value=data.customer.display_name;
 edit.elements.namedItem("customer_type").value=data.customer.customer_type;
}
async function safeApi(url,options={}){
 const response=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json",...(options.headers||{})},...options});
 if(response.redirected||!(response.headers.get("content-type")||"").includes("application/json"))
  throw Error("Sign in to the owner CRM before editing this customer.");
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||"The customer relationship could not be verified.");
 return data;
}
function closeJob(){
 active=null;
 $("customer-rel-job").hidden=true;
 $("customer-relationship-overview").hidden=false;
 document.querySelector("main")?.classList.remove("ewm-relation-editing");
 for(const form of document.querySelectorAll("[data-customer-rel-form]"))form.hidden=true;
}
async function openJob(type){
 if(!types[type]||!customerId||busy)return;
 active=type;
 $("customer-rel-job-title").textContent=types[type][0];
 $("customer-rel-job-description").textContent=types[type][1];
 $("customer-rel-result").textContent="";
 $("customer-rel-job").hidden=false;
 $("customer-relationship-overview").hidden=true;
 document.querySelector("main")?.classList.add("ewm-relation-editing");
 for(const form of document.querySelectorAll("[data-customer-rel-form]"))form.hidden=form.dataset.customerRelForm!==type;
 $("customer-relationships").scrollIntoView({block:"start"});
 if(type==="link-contact"||type==="link-property")$("customer-rel-result").textContent="Search for the exact existing person or property, then select the correct match. No permission is assumed.";
}
async function saveAction(form,type){
 if(busy||!customerId||type!==active)return;
 const data=Object.fromEntries(new FormData(form));
 const map={contact:"add_contact_detail",property:"add_property_detail",project:"create_repeat_opportunity",
  edit:"update_customer","link-contact":"link_contact","link-property":"link_property",
  "unlink-contact":"unlink_contact","unlink-property":"unlink_property"};
 if(!map[type])return;
 const body={...data,customer_id:customerId,action:map[type]};
 if(type==="link-contact"||type==="link-property")body.is_primary=form.elements.namedItem("is_primary")?.checked===true;
 if(type==="unlink-contact"||type==="unlink-property"){
  if(form.elements.namedItem("confirmed")?.checked!==true){$("customer-rel-result").textContent="Confirm the exact incorrect relationship before saving.";return;}
  if(!window.confirm("Disconnect this exact relationship from the customer? Existing people, property and project history will not be deleted."))return;
  body.confirmed=true;
 }
 busy=true;
 const button=form.querySelector('button[type="submit"]');
 if(button)button.disabled=true;
 $("customer-rel-result").textContent="Checking the details and saving this customer record…";
 try{
  const result=await safeApi("/api/crm/customer-relationships",{method:"POST",
   headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const success=result.already_linked?"This verified relationship was already recorded.":
   result.already_saved?"These details were already recorded; no duplicate added.":
   result.pending_identity?"Details saved for review; not yet a verified contact or property link.":
   "Saved to the customer. No email or marketing permission was created.";
  closeJob();
  if(refreshCustomer)await refreshCustomer();
  $("record-status").textContent=success;
 }catch(e){
  $("customer-rel-result").textContent=e.message||"Could not save. The existing records were not deleted.";
 }finally{busy=false;if(button)button.disabled=false;}
}
export function initialiseCustomerRelationships(id,refresh){
 if(!id)return;
 customerId=id;refreshCustomer=refresh;
 for(const button of document.querySelectorAll("[data-customer-relation]"))
  button.addEventListener("click",()=>void openJob(button.dataset.customerRelation));
 $("customer-rel-back").addEventListener("click",closeJob);
 async function searchExisting(kind){
  const contact=kind==="contact";
  const input=$(contact?"customer-rel-search-contact":"customer-rel-search-property");
  const select=$(contact?"customer-rel-existing-contact":"customer-rel-existing-property");
  if(!input||input.value.trim().length<2){$("customer-rel-result").textContent="Enter at least two characters to search.";return;}
  const button=$(contact?"customer-rel-find-contact":"customer-rel-find-property");
  const mine=++loadSeq;button.disabled=true;$("customer-rel-result").textContent="Searching saved CRM records…";
  try{
   const url="/api/crm/customer-relationships?lookup=search&kind="+(contact?"person":"property")+"&q="+encodeURIComponent(input.value.trim());
   const data=await safeApi(url);
   if(mine!==loadSeq)return;
   const records=contact?data.people:data.properties;
   pickOptions(select,records||[],contact?
    person=>[person.full_name,person.email,Number(person.do_not_contact)===1?"DO NOT CONTACT":""].filter(Boolean).join(" · "):
    property=>[property.property_name,property.address_line,property.suburb,property.state,property.postcode].filter(Boolean).join(", "));
   $("customer-rel-result").textContent=(records||[]).length+" possible matches. Check identity and location before linking.";
  }catch(error){$("customer-rel-result").textContent=error.message||"Existing records could not be searched.";}
  finally{button.disabled=false;}
 }
 $("customer-rel-find-contact").addEventListener("click",()=>void searchExisting("contact"));
 $("customer-rel-find-property").addEventListener("click",()=>void searchExisting("property"));
 $("customer-rel-history").addEventListener("click",()=>{$("customer-history-card")?.scrollIntoView({block:"start"});});
 for(const form of document.querySelectorAll("[data-customer-rel-form]")){
  form.addEventListener("submit",event=>{event.preventDefault();void saveAction(form,form.dataset.customerRelForm);});
 }
 const action=new URLSearchParams(location.search).get("relation");
 if(types[action])void openJob(action);
}
export function renderCustomerRelationships(data){if(data?.customer)buildOverview(data);}
