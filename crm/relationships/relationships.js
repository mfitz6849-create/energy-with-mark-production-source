const $ = (selector, root = document) => root.querySelector(selector);
const status = $("#relationship-status");
const list = $("#customer-list");
const detail = $("#customer-detail");
const title = $("#detail-title");
const state = { customers: [], people: [], properties: [], selected: null };
const node = (tag, value = "", className = "") => { const el = document.createElement(tag); el.textContent = value; if (className) el.className = className; return el; };
function say(message, ok = false) { status.textContent = message; status.className = `crm-status${ok ? " success" : " error"}`; }
async function request(method, body) {
  const response = await fetch("/api/crm/customer-relationships", { method, credentials: "same-origin", headers: method === "POST" ? { "content-type": "application/json" } : undefined, body: method === "POST" ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Customer relationship request failed.");
  return data;
}
function addSection(parent, heading, rows, labeler) {
  const section = node("section", "", "relationship-subsection");
  section.append(node("h3", heading));
  if (!rows.length) section.append(node("p", "No records linked yet.", "relationship-empty"));
  else {
    const items = node("div", "", "relationship-items");
    for (const row of rows) { const item = node("article", "", "relationship-item"); const parts = labeler(row); item.append(node("strong", parts[0])); if (parts[1]) item.append(node("small", parts[1])); if (parts[2]) item.append(node("small", parts[2], "relationship-meta")); items.append(item); }
    section.append(items);
  }
  parent.append(section);
  return section;
}
function selectOptions(select, rows, labeler, emptyLabel) {
  select.replaceChildren(new Option(emptyLabel, ""));
  for (const row of rows) select.add(new Option(labeler(row), row.id));
}
function buildForm(titleText, fields, action, submitLabel) {
  const section = node("section", "", "relationship-subsection"); section.append(node("h3", titleText));
  const form = node("form", "", "relationship-form");
  for (const field of fields) {
    const label = node("label", field.label);
    let control;
    if (field.type === "select") {
      control = document.createElement("select"); control.name = field.name; control.required = field.required !== false;
      selectOptions(control, field.options, field.labeler || (item => item.label), field.placeholder || "Choose…");
    } else if (field.type === "checkbox") {
      label.className = "check-row"; control = document.createElement("input"); control.type = "checkbox"; control.name = field.name;
    } else {
      control = document.createElement(field.type === "textarea" ? "textarea" : "input"); control.name = field.name; control.required = field.required !== false;
      if (field.type !== "textarea") control.type = field.type || "text";
      if (field.maxLength) control.maxLength = field.maxLength;
      if (field.placeholder) control.placeholder = field.placeholder;
    }
    label.append(control); form.append(label);
  }
  const button = node("button", submitLabel); button.type = "submit"; form.append(button);
  form.addEventListener("submit", async event => { event.preventDefault(); button.disabled = true; try { const data = Object.fromEntries(new FormData(form)); for (const field of fields) { if (field.type === "checkbox") data[field.name] = form.elements.namedItem(field.name).checked; } await action(data); form.reset(); await load(state.selected); say("Relationship saved and added to the owner timeline.", true); } catch (error) { say(error instanceof Error ? error.message : "Relationship could not be saved."); } finally { button.disabled = false; } });
  section.append(form); return section;
}
function renderCustomers() {
  list.replaceChildren();
  if (!state.customers.length) { list.append(node("p", "No customer records are available.", "relationship-empty")); return; }
  for (const customer of state.customers) {
    const button = node("button", "", "relationship-card"); button.type = "button"; button.setAttribute("aria-current", customer.id === state.selected ? "true" : "false");
    button.append(node("strong", customer.display_name), node("small", `${customer.customer_type} · ${customer.contact_count} contacts · ${customer.property_count} sites · ${customer.opportunity_count} open opportunities`));
    button.addEventListener("click", () => load(customer.id)); list.append(button);
  }
}
async function renderCustomer(id) {
  detail.replaceChildren();
  if (!id) { title.textContent = "Select a customer"; detail.append(node("p", "Choose a customer or add a new relationship to begin.", "crm-meta")); return; }
  const detailResponse = await fetch(`/api/crm/customer-relationships?customer_id=${encodeURIComponent(id)}`, { credentials: "same-origin" });
  const record = await detailResponse.json(); if (!detailResponse.ok) throw new Error(record.error || "Customer could not be loaded.");
  const c = record.customer; title.textContent = c.display_name;
  detail.append(node("p", `Customer type: ${c.customer_type}. Existing contact suppression and permissions remain on each contact record.`, "relationship-warning"));
  addSection(detail, "Contacts", record.contacts, row => [`${row.full_name}${row.is_primary ? " · Primary" : ""}`, `${row.role} · ${row.email}${row.phone ? ` · ${row.phone}` : ""}`, Number(row.do_not_contact) === 1 ? "Do not contact is active." : "Contact suppression is not active; permissions still need a separate record."]);
  addSection(detail, "Properties and service locations", record.properties, row => [`${row.property_name || row.property_type}${row.is_primary ? " · Primary" : ""}`, `${row.relationship} · ${[row.suburb,row.state,row.postcode].filter(Boolean).join(" ")}`, row.address_line || ""]);
  addSection(detail, "Opportunities", record.opportunities, row => [row.interest, `${row.stage} · next: ${row.next_action}`, `${row.created_at}${row.property_id ? ` · property ${row.property_id}` : ""}`]);
  const events = addSection(detail, "Relationship history", record.events, row => [row.event_type.replaceAll("_", " "), `${row.occurred_at} · ${row.actor_email}`, `${row.subject_type} ${row.subject_id}`]);
  events.classList.add("relationship-events");
  const edit = buildForm("Update customer details", [
    { name: "display_name", label: "Customer or organisation name", maxLength: 160 },
    { name: "customer_type", label: "Type", type: "select", options: ["individual","household","business","farm","community","partner","unknown"].map(value => ({id:value,label:value})) },
  ], data => request("POST", { action: "update_customer", customer_id: c.id, display_name: data.display_name, customer_type: data.customer_type }), "Save customer details");
  edit.querySelector('[name="display_name"]').value = c.display_name; edit.querySelector('[name="customer_type"]').value = c.customer_type; detail.append(edit);
  const contact = buildForm("Link an existing contact", [
    { name: "person_id", label: "Contact", type: "select", options: state.people, labeler: person => `${person.full_name} · ${person.email}` },
    { name: "role", label: "Relationship", type: "select", options: ["primary_contact","decision_maker","site_contact","billing_contact","other"].map(value => ({id:value,label:value.replaceAll("_", " ")})) },
    { name: "is_primary", label: "Set as the primary contact (this changes the primary link on the selected customer and contact)", type: "checkbox" },
  ], data => request("POST", { action: "link_contact", customer_id: c.id, person_id: data.person_id, role: data.role, is_primary: data.is_primary }), "Link contact"); detail.append(contact);
  const property = buildForm("Link an existing property", [
    { name: "property_id", label: "Property", type: "select", options: state.properties, labeler: row => `${row.property_name || row.property_type} · ${[row.suburb,row.state,row.postcode].filter(Boolean).join(" ")} · ${row.id}` },
    { name: "relationship", label: "Relationship", type: "select", options: ["service_location","owner","tenant","managed_site","other"].map(value => ({id:value,label:value.replaceAll("_", " ")})) },
    { name: "is_primary", label: "Mark as a primary service location", type: "checkbox" },
  ], data => request("POST", { action: "link_property", customer_id: c.id, property_id: data.property_id, relationship: data.relationship, is_primary: data.is_primary }), "Link property"); detail.append(property);
  const opportunity = buildForm("Open a separate opportunity", [
    { name: "interest", label: "Customer direction or opportunity", maxLength: 160, placeholder: "Use the customer's actual request" },
    { name: "property_id", label: "Property (optional)", type: "select", required: false, options: state.properties, labeler: row => `${row.property_name || row.property_type} · ${[row.suburb,row.state,row.postcode].filter(Boolean).join(" ")} · ${row.id}` },
    { name: "next_action", label: "Next owner action", maxLength: 200, placeholder: "For example: review the customer's new request" },
  ], data => request("POST", { action: "create_repeat_opportunity", customer_id: c.id, interest: data.interest, property_id: data.property_id || null, next_action: data.next_action }), "Create opportunity for owner review");
  opportunity.prepend(node("p", "This creates an owner-review opportunity only. It does not contact the customer or change earlier opportunities.", "crm-meta")); detail.append(opportunity);
}
async function load(selected = state.selected) {
  const [customerData, lookups] = await Promise.all([request("GET", null), fetch("/api/crm/customer-relationships?lookup=1", { credentials: "same-origin" }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error); return data; })]);
  state.customers = customerData.customers || []; state.people = lookups.people || []; state.properties = lookups.properties || [];
  state.selected = state.customers.some(customer => customer.id === selected) ? selected : state.customers[0]?.id || null;
  renderCustomers(); await renderCustomer(state.selected);
}
$("#create-customer-form").addEventListener("submit", async event => { event.preventDefault(); const form = event.currentTarget; const button = form.querySelector("button"); button.disabled = true; try { const fields = Object.fromEntries(new FormData(form)); const result = await request("POST", { action: "create_customer", ...fields }); await load(result.customer_id); form.reset(); say("Customer added. Add existing contacts and service locations to connect the records.", true); } catch (error) { say(error instanceof Error ? error.message : "Customer could not be added."); } finally { button.disabled = false; } });
load().then(() => say("Customer relationships loaded. No customer was contacted.", true)).catch(error => say(error instanceof Error ? error.message : "Customer relationships could not be loaded."));

