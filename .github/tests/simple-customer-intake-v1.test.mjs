import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Customers page is a short searchable directory with one add-customer action and Today styling",()=>{
 const h=read("crm/customers/index.html"),s=read("crm/customers/simple-customers.mjs");
 assert.match(h,/href="\/crm\/customer\/\?new=1" id="add-customer"/);
 assert.match(h,/crm\/owner-simple\.css/);
 assert.match(h,/href="\/crm\/today\//);
 assert.match(h,/id="customer-search"/);
 assert.match(h,/id="customer-results"/);
 assert.doesNotMatch(h,/customer-energy-review|customer-draft-form|id="customer-more-details"/);
 assert.match(s,/\/api\/crm\/customers-directory\?mode=/);
 assert.match(s,/setTimeout\(\(\)=>void load\(\),280\)/);
 assert.match(s,/\/crm\/customer\/\?id=/);
 assert.match(s,/\/crm\/customers\/guide\/\?focus_enquiry=/);
 assert.match(read("crm/customers/guide/index.html"),/customer-guide\.mjs/);
});
test("New customer screen has easy contact, property, product and note sections",()=>{
 const h=read("crm/customer/index.html"),s=read("crm/customer/customer-record.mjs");
 for(const key of ["name","customer_type","contact_name","phone","email","address","suburb","state","postcode","notes","source","interests"])
  assert.match(h,new RegExp('name="'+key+'"'));
 for(const interest of ["solar","battery","solar_battery","energy_assessment","bill_review","commercial_solar","roofreturn","ev_charging"])
  assert.match(h,new RegExp('value="'+interest+'"'));
 assert.match(s,/action="create_intake"|body\.action="create_intake"/);
 assert.match(s,/action:"record_contact"/);
 assert.match(s,/\/api\/crm\/customer-relationships\?customer_id=/);
 assert.match(s,/window\.location\.assign\("\/crm\/customer\/\?id="/);
 assert.match(s,/possible-duplicates/);
 assert.match(h,/Saving their details does not automatically give permission/);
});
test("Existing D1 customer intake safeguards do not fabricate email, consent or messages",()=>{
 const src=read("functions/api/crm/customer-intake.ts");
 assert.match(src,/requireOwner/);
 assert.match(src,/isOwnerApplicationHost/);
 assert.match(src,/request\.headers\.get\("origin"\)/);
 assert.match(src,/create_intake/);
 assert.match(src,/INSERT INTO people/);
 assert.match(src,/INSERT INTO customers/);
 assert.match(src,/customer_relationship_events/);
 assert.match(src,/existing_customer_id/);
 assert.match(src,/marketing_consent:"not_recorded"/);
 assert.match(src,/outreach_authorised:false/);
 assert.match(src,/if\(email\)/);
 assert.doesNotMatch(src,/contact_consent\s*[:=]\s*1|marketing_consent\s*[:=]\s*1|INSERT INTO enquiries|\.send\(/);
});
test("Directory is owner protected and uses bound full customer, property and contact searches",()=>{
 const src=read("functions/api/crm/customers-directory.ts");
 assert.match(src,/requireOwner/);
 assert.match(src,/customer_relationship_events/);
 assert.match(src,/customer_contacts/);
 assert.match(src,/customer_properties/);
 assert.match(src,/ORDER BY/);
 assert.match(src,/LIMIT \?/);
 assert.match(src,/15:50/);
 assert.doesNotMatch(src,/limit\s+200\s*\)/i);
});
test("The manual customer note is owner-reported, never a verified SMS or email action",()=>{
 const src=read("functions/api/crm/customer-intake.ts");
 assert.match(src,/action==="record_contact"/);
 assert.match(src,/owner_reported/);
 assert.match(src,/No SMS, email, appointment or marketing consent was created/);
 assert.match(read("crm/customer/index.html"),/Record what happened/);
});
