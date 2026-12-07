import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../../"+f,import.meta.url),"utf8");
test("Relationships is now the existing single customer record, not a duplicate customer register",()=>{
 const page=read("crm/customer/index.html"),js=read("crm/customer/customer-record.mjs"),
  menu=read("crm/shared/owner-ui.js"),legacy=read("crm/relationships/index.html");
 for(const id of ["customer-relationships","customer-relationship-contacts","customer-relationship-properties",
  "customer-relationship-opportunities","customer-relationship-pending","customer-rel-job","customer-history"])
  assert.ok(page.includes('id="'+id+'"'),id);
 for(const action of ["contact","property","project","edit","link-contact","link-property","unlink-contact","unlink-property"])
  assert.ok(page.includes('data-customer-relation="'+action+'"'),action);
 assert.ok(page.includes("crm/customer/customer-relationships.css"));
 assert.ok(js.includes("renderCustomerRelationships(data)"));
 assert.ok(js.includes("initialiseCustomerRelationships"));
 assert.doesNotMatch(menu, /label:"Relationships",href:"\/crm\/relationships\//);
 assert.match(legacy,/location\.replace\(safe\?/);
 assert.match(legacy,/customer_id/);
 assert.doesNotMatch(legacy,/relationships\.js/);
 assert.match(legacy,/\/crm\/customer\/\?id=/);
});
test("Add contact and property perform exact-match linking or save unverified details, without false identity or consent",()=>{
 const api=read("functions/api/crm/customer-relationships.ts");
 assert.match(api,/action==="add_contact_detail"/);
 assert.match(api,/action==="add_property_detail"/);
 assert.match(api,/unverified_contact_detail/);
 assert.match(api,/unverified_property_detail/);
 assert.match(api,/identity_confirmed:false/);
 assert.match(api,/contact_consent_granted:false/);
 assert.match(api,/lower\(email\)=\?/);
 assert.match(api,/full_name\|\|""\)\.trim\(\)\.toLowerCase\(\)===name\.toLowerCase\(\)/);
 assert.match(api,/const competing=/);
 assert.match(api,/owner_entered_exact_address_existing_customer_contact/);
 assert.doesNotMatch(api,/INSERT INTO people\(/);
 assert.doesNotMatch(api,/INSERT INTO properties\(/);
 assert.doesNotMatch(api,/UPDATE people SET do_not_contact=0/);
 assert.doesNotMatch(api,/\.send\(/);
});
test("Owner edits have exact customer IDs, audit trail, safe correction and protected active opportunities",()=>{
 const api=read("functions/api/crm/customer-relationships.ts");
 assert.match(api,/requireOwner/);
 assert.match(api,/request\.headers\.get\("origin"\)/);
 assert.match(api,/writeEvent\(env/);
 assert.match(api,/if\(Number\(linked\.is_primary\)===1\)/);
 assert.match(api,/SELECT id FROM opportunities WHERE customer_id=\?/);
 assert.match(api,/AND is_primary=0/);
 assert.match(api,/DELETE FROM "\+table/);
 assert.match(api,/owner_manual_correction/);
 assert.ok(api.includes("datetime(created_at)>="));
 assert.match(api,/await env\.DB\.batch/);
});
test("Customer view shows each verified contact, property and opportunity, plus pending notes",()=>{
 const api=read("functions/api/crm/customer-relationships.ts"),
  js=read("crm/customer/customer-relationships.mjs");
 assert.match(api,/SELECT p\.id,p\.full_name,p\.email,p\.phone,p\.do_not_contact,cc\.role,cc\.is_primary/);
 assert.match(api,/FROM customer_properties cp JOIN properties p/);
 assert.match(api,/FROM opportunities WHERE customer_id=\?/);
 assert.match(api,/pending_details:pendingDetails\.results/);
 assert.match(js,/Saved details awaiting verification/);
 assert.match(js,/p.role/);
 assert.match(js,/do_not_contact/);
 assert.match(js,/ewm-relation-editing/);
 assert.match(js,/customer-rel-history/);
 assert.match(js,/lookup=search/);
 assert.match(api,/lookup"\) === "search"/);
 assert.match(api,/LIMIT 30/);
});
test("Focus UI shows only one task with the Today design and no automatic communications",()=>{
 const css=read("crm/customer/customer-relationships.css"),
  script=read("crm/customer/customer-relationships.mjs");
 assert.match(css,/main\.ewm-relation-editing/);
 assert.match(css,/background:#123951/);
 assert.match(script,/document\.querySelector\("main"\)\?\.classList\.add\("ewm-relation-editing"\)/);
 assert.match(script,/form\.elements\.namedItem\("confirmed"\)/);
 assert.match(script,/No email or marketing permission was created/);
 assert.doesNotMatch(script,/send_email|authorize_marketing|submit_to_provider|window\.open\(/);
});
test("Old entrypoints and work routing point to Customers and Proposals",()=>{
 const old=read("crm/relationships/index.html"),
  home=read("crm/index.html"),directory=read("crm/customers/index.html"),
  work=read("crm/work/work-policy.mjs");
 assert.match(old,/\/crm\/customers\//);
 assert.match(home,/\/crm\/customers\//);
 assert.match(directory,/\/crm\/customer\/?/);
 assert.match(work,/Installation, aftercare and referrals/);
 assert.match(work,/href:"\/crm\/proposals\/"/);
});
