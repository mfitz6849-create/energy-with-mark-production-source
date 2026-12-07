import { requireOwner, isOwnerApplicationHost, type Env } from "../../_auth";

type RelationshipEnv = Env & { DB: D1Database };
type Context = { request: Request; env: RelationshipEnv };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
const fail = (message: string, status: number) => json({ error: message }, status);
const id = () => crypto.randomUUID();
const customerTypes = new Set(["individual", "household", "business", "farm", "community", "partner", "unknown"]);
const contactRoles = new Set(["primary_contact", "decision_maker", "site_contact", "billing_contact", "other"]);
const propertyRelationships = new Set(["service_location", "owner", "tenant", "managed_site", "other"]);
const states=new Set(["VIC","NSW","QLD","SA","WA","TAS","ACT","NT"]);
const validText=(s:string,n:number)=>s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
const emailFormat=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const text = (value: unknown, max: number, required = false): string | null => {
  if (typeof value !== "string") return required ? null : "";
  const result = value.trim();
  return (result.length > max || (required && !result)) ? null : result;
};
const owner = async (request: Request, env: RelationshipEnv) => {
  if (!isOwnerApplicationHost(new URL(request.url).hostname)) return null;
  return requireOwner(request, env);
};
const changes = (result: D1Result | undefined) => Number(result?.meta?.changes ?? 0);

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16_384 || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

async function writeEvent(env: RelationshipEnv, customerId: string, actor: string, eventType: string, subjectType: string, subjectId: string, details: Record<string, unknown>) {
  return env.DB.prepare(`INSERT INTO customer_relationship_events
    (id,customer_id,actor_email,event_type,subject_type,subject_id,details_json,occurred_at)
    VALUES (?,?,?,?,?,?,?,?)`)
    .bind(id(), customerId, actor, eventType, subjectType, subjectId, JSON.stringify(details), new Date().toISOString());
}

export const onRequestGet = async ({ request, env }: Context): Promise<Response> => {
  if (!await owner(request, env)) return fail("Owner access required.", 403);
  const url = new URL(request.url);
  try {
    // Narrow owner-only lookup for the new single-customer guided actions.
    // Do not expose every email/property in a 500-row dropdown.
    if (url.searchParams.get("lookup") === "search") {
      const kind=url.searchParams.get("kind"),q=text(url.searchParams.get("q"),120);
      if(!q||q.length<2||!["person","property"].includes(kind||""))return fail("Enter at least two characters to find a contact or property.",400);
      if(kind==="person"){
        const r=await env.DB.prepare("SELECT id,full_name,email,phone,do_not_contact FROM people WHERE instr(lower(coalesce(full_name,'')||' '||coalesce(email,'')||' '||coalesce(phone,'')),lower(?))>0 ORDER BY full_name COLLATE NOCASE LIMIT 30").bind(q).all();
        return json({ok:true,people:r.results||[],limit:30,permissions_not_inferred:true});
      }
      const r=await env.DB.prepare("SELECT id,person_id,property_name,property_type,address_line,suburb,state,postcode FROM properties WHERE instr(lower(coalesce(property_name,'')||' '||coalesce(address_line,'')||' '||coalesce(suburb,'')||' '||coalesce(postcode,'')),lower(?))>0 ORDER BY created_at DESC LIMIT 30").bind(q).all();
      return json({ok:true,properties:r.results||[],limit:30,identity_not_inferred:true});
    }
    if (url.searchParams.get("lookup") === "1") {
      const [people, properties] = await Promise.all([
        env.DB.prepare(`SELECT id,full_name,email,phone,do_not_contact FROM people ORDER BY full_name COLLATE NOCASE LIMIT 500`).all(),
        env.DB.prepare(`SELECT id,person_id,property_type,property_name,suburb,state,postcode FROM properties ORDER BY created_at DESC LIMIT 500`).all(),
      ]);
      return json({ people: people.results ?? [], properties: properties.results ?? [] });
    }
    const customerId = text(url.searchParams.get("customer_id"), 200);
    if (!customerId) {
      const result = await env.DB.prepare(`SELECT c.id,c.customer_type,c.display_name,c.created_at,
        (SELECT COUNT(*) FROM customer_contacts cc WHERE cc.customer_id=c.id) AS contact_count,
        (SELECT COUNT(*) FROM customer_properties cp WHERE cp.customer_id=c.id) AS property_count,
        (SELECT COUNT(*) FROM opportunities o WHERE o.customer_id=c.id AND o.stage NOT IN ('project_cancelled','closed_not_proceeding')) AS opportunity_count
        FROM customers c ORDER BY c.updated_at DESC LIMIT 200`).all();
      return json({ customers: result.results ?? [] });
    }
    const customer = await env.DB.prepare(`SELECT id,customer_type,display_name,created_at,updated_at FROM customers WHERE id=?`).bind(customerId).first();
    if (!customer) return fail("Customer relationship was not found.", 404);
    const [contacts, properties, opportunities, events, initialIntake, proposals, pendingDetails] = await Promise.all([
      env.DB.prepare(`SELECT p.id,p.full_name,p.email,p.phone,p.do_not_contact,cc.role,cc.is_primary,cc.created_at
        FROM customer_contacts cc JOIN people p ON p.id=cc.person_id WHERE cc.customer_id=?
        ORDER BY cc.is_primary DESC,p.full_name COLLATE NOCASE`).bind(customerId).all(),
      env.DB.prepare(`SELECT p.id,p.person_id,p.property_type,p.property_name,p.address_line,p.suburb,p.state,p.postcode,cp.relationship,cp.is_primary
        FROM customer_properties cp JOIN properties p ON p.id=cp.property_id WHERE cp.customer_id=?
        ORDER BY cp.is_primary DESC,p.created_at DESC`).bind(customerId).all(),
      env.DB.prepare(`SELECT id,person_id,property_id,interest,stage,next_action,next_action_at,created_at,updated_at
        FROM opportunities WHERE customer_id=? ORDER BY created_at DESC LIMIT 200`).bind(customerId).all(),
      env.DB.prepare(`SELECT id,actor_email,event_type,subject_type,subject_id,details_json,occurred_at
        FROM customer_relationship_events WHERE customer_id=? ORDER BY occurred_at DESC LIMIT 100`).bind(customerId).all(),
      env.DB.prepare("SELECT details_json FROM customer_relationship_events WHERE customer_id=? AND event_type='customer_created' ORDER BY occurred_at ASC LIMIT 1").bind(customerId).first<{details_json:string}>(),
      env.DB.prepare("SELECT pp.id,pp.enquiry_id,e.reference,pp.pdf_filename,pp.proposal_version,pp.send_status,pp.accepted_at,pp.class_a_status,pp.created_at FROM proposal_presentations pp JOIN enquiries e ON e.id=pp.enquiry_id JOIN opportunities o ON o.id=e.opportunity_id WHERE o.customer_id=? ORDER BY pp.created_at DESC LIMIT 50").bind(customerId).all(),
      env.DB.prepare("SELECT id,event_type,details_json,occurred_at FROM customer_relationship_events WHERE customer_id=? AND event_type='customer_updated' AND json_extract(details_json,'$.record_kind') IN ('unverified_contact_detail','unverified_property_detail') ORDER BY occurred_at DESC LIMIT 40").bind(customerId).all(),
    ]);
    let initial:Record<string,unknown>|null=null;
    if(initialIntake?.details_json){
      try{const v=JSON.parse(initialIntake.details_json);if(v?.record_kind==="manual_customer_intake")initial=v;}catch{}
    }
    return json({ customer, contacts: contacts.results ?? [], properties: properties.results ?? [],
      opportunities: opportunities.results ?? [], proposals:proposals.results??[], events: events.results ?? [], pending_details:pendingDetails.results??[], initial_intake:initial });
  } catch (error) {
    console.error("Customer relationship read failed", error instanceof Error ? error.message : "unknown_error");
    return fail("Customer relationships are temporarily unavailable.", 503);
  }
};

export const onRequestPost = async ({ request, env }: Context): Promise<Response> => {
  const actor = await owner(request, env);
  if (!actor) return fail("Owner access required.", 403);
  if (request.headers.get("origin") !== new URL(request.url).origin) return fail("Same-origin owner access is required.", 403);
  const body = await readBody(request);
  if (!body) return fail("Provide a valid request under 16 KB.", 400);
  const action = text(body.action, 40, true);
  try {
    if (action === "create_customer") {
      const displayName = text(body.display_name, 160, true);
      const customerType = text(body.customer_type, 30, true);
      if (!displayName || !customerType || !customerTypes.has(customerType)) return fail("Provide a customer name and supported type.", 400);
      const customerId = id(), at = new Date().toISOString();
      const result = await env.DB.batch([
        env.DB.prepare(`INSERT INTO customers (id,customer_type,display_name,created_at,updated_at) VALUES (?,?,?,?,?)`).bind(customerId, customerType, displayName, at, at),
        writeEvent(env, customerId, actor.email, "customer_created", "customer", customerId, { customer_type: customerType }),
      ]);
      if (changes(result[0]) !== 1 || changes(result[1]) !== 1) return fail("Customer could not be saved.", 409);
      return json({ ok: true, customer_id: customerId }, 201);
    }

    const customerId = text(body.customer_id, 200, true);
    if (!customerId) return fail("Select a customer relationship.", 400);
    const exists = await env.DB.prepare(`SELECT id FROM customers WHERE id=?`).bind(customerId).first();
    if (!exists) return fail("Customer relationship was not found.", 404);

    if (action === "update_customer") {
      const displayName = text(body.display_name, 160, true);
      const customerType = text(body.customer_type, 30, true);
      if (!displayName || !customerType || !customerTypes.has(customerType)) return fail("Provide a customer name and supported type.", 400);
      const at = new Date().toISOString();
      const result = await env.DB.batch([
        env.DB.prepare(`UPDATE customers SET display_name=?,customer_type=?,updated_at=? WHERE id=?`).bind(displayName, customerType, at, customerId),
        writeEvent(env, customerId, actor.email, "customer_updated", "customer", customerId, { customer_type: customerType }),
      ]);
      if (changes(result[0]) !== 1 || changes(result[1]) !== 1) return fail("Customer changes could not be saved.", 409);
      return json({ ok: true, customer_id: customerId });
    }

    if (action === "link_contact") {
      const personId = text(body.person_id, 200, true);
      const role = text(body.role, 40, true);
      const isPrimary = body.is_primary === true;
      if (!personId || !role || !contactRoles.has(role)) return fail("Choose an existing contact and supported relationship role.", 400);
      const person = await env.DB.prepare(`SELECT id FROM people WHERE id=?`).bind(personId).first();
      if (!person) return fail("Contact was not found.", 404);
      if(isPrimary){
        const elsewhere=await env.DB.prepare("SELECT customer_id FROM customer_contacts WHERE person_id=? AND customer_id<>? AND is_primary=1 LIMIT 1")
          .bind(personId,customerId).first();
        if(elsewhere)return fail("This person is already the primary contact for another customer. Check the existing relationship before changing their primary assignment.",409);
      }
      const at = new Date().toISOString();
      const statements = [];
      if (isPrimary) {
        statements.push(env.DB.prepare(`UPDATE customer_contacts SET is_primary=0 WHERE customer_id=? AND is_primary=1`).bind(customerId));
        // The competing-primary check above prohibits silently altering another customer.
      }
      statements.push(env.DB.prepare(`INSERT INTO customer_contacts (customer_id,person_id,role,is_primary,created_by,created_at)
        VALUES (?,?,?,?,?,?) ON CONFLICT(customer_id,person_id) DO UPDATE SET role=excluded.role,
        is_primary=CASE WHEN excluded.is_primary=1 THEN 1 ELSE customer_contacts.is_primary END`)
        .bind(customerId, personId, role, isPrimary ? 1 : 0, actor.email, at));
      statements.push(writeEvent(env, customerId, actor.email, "contact_linked", "person", personId, { role, is_primary: isPrimary }));
      const result = await env.DB.batch(statements);
      if (changes(result[result.length - 2]) !== 1 || changes(result[result.length - 1]) !== 1) return fail("Contact relationship could not be saved.", 409);
      return json({ ok: true, customer_id: customerId, person_id: personId });
    }

    if (action === "link_property") {
      const propertyId = text(body.property_id, 200, true);
      const relationship = text(body.relationship, 40, true);
      const isPrimary = body.is_primary === true;
      if (!propertyId || !relationship || !propertyRelationships.has(relationship)) return fail("Choose an existing property and supported relationship.", 400);
      const property = await env.DB.prepare(`SELECT id FROM properties WHERE id=?`).bind(propertyId).first();
      if (!property) return fail("Property was not found.", 404);
      const at = new Date().toISOString();
      const statements:D1PreparedStatement[]=[];
      if(isPrimary)statements.push(env.DB.prepare("UPDATE customer_properties SET is_primary=0 WHERE customer_id=? AND is_primary=1").bind(customerId));
      statements.push(env.DB.prepare(`INSERT INTO customer_properties (customer_id,property_id,relationship,is_primary,created_by,created_at)
          VALUES (?,?,?,?,?,?) ON CONFLICT(customer_id,property_id) DO UPDATE SET relationship=excluded.relationship,is_primary=excluded.is_primary`)
          .bind(customerId, propertyId, relationship, isPrimary ? 1 : 0, actor.email, at));
      statements.push(writeEvent(env, customerId, actor.email, "property_linked", "property", propertyId, { relationship, is_primary: isPrimary }));
      const result = await env.DB.batch(statements);
      if (changes(result[result.length-2]) !== 1 || changes(result[result.length-1]) !== 1) return fail("Property relationship could not be saved.", 409);
      return json({ ok: true, customer_id: customerId, property_id: propertyId });
    }

    // Owner-entered contact details: only an exact existing person with matching name
    // AND email may be linked automatically, and only when no competing primary customer
    // relationship exists. Unknown people remain unverified notes, not duplicate contacts.
    if(action==="add_contact_detail"){
      const name=text(body.name,160,true),email=text(body.email,254)?.toLowerCase()||"",
        phone=text(body.phone,60)||"",role=text(body.role,40,true)||"other";
      if(!name||!validText(name,160)||!emailFormat.test(email)&&!!email||
        !validText(phone,60)||phone&&!/^[+0-9 .()\-]{4,60}$/.test(phone)||
        !role||!contactRoles.has(role))return fail("Enter the contact name and any correct email or phone, then choose their role.",400);
      if(email){
        const matches=await env.DB.prepare("SELECT id,full_name,email,do_not_contact FROM people WHERE lower(email)=? LIMIT 2").bind(email).all<any>();
        const person=(matches.results||[]).length===1?matches.results[0]:null;
        if(person&&String(person.full_name||"").trim().toLowerCase()===name.toLowerCase()){
          const competing=await env.DB.prepare("SELECT customer_id FROM customer_contacts WHERE person_id=? AND is_primary=1 AND customer_id<>? LIMIT 1").bind(person.id,customerId).first<any>();
          const already=await env.DB.prepare("SELECT person_id FROM customer_contacts WHERE customer_id=? AND person_id=?").bind(customerId,person.id).first();
          if(already)return json({ok:true,already_linked:true,linked:true,customer_id:customerId,person_id:person.id,no_contact_sent:true});
          if(!competing){
            const isPrimary=await env.DB.prepare("SELECT person_id FROM customer_contacts WHERE customer_id=? AND is_primary=1 LIMIT 1").bind(customerId).first();
            const primary=isPrimary?0:1,at=new Date().toISOString();
            const rows=await env.DB.batch([
              env.DB.prepare("INSERT OR IGNORE INTO customer_contacts(customer_id,person_id,role,is_primary,created_by,created_at) VALUES(?,?,?,?,?,?)")
                .bind(customerId,person.id,role,primary,actor.email,at),
              writeEvent(env,customerId,actor.email,"contact_linked","person",person.id,
                {role,is_primary:!!primary,source:"owner_confirmed_exact_email_and_name",automatically_linked:true,contact_consent_granted:false})
            ]);
            if(changes(rows[0])===1&&changes(rows[1])===1)return json({ok:true,linked:true,customer_id:customerId,person_id:person.id,no_contact_sent:true});
          }
        }
      }
      // No fabricated person row, email address, consent or unsolicited marketing.
      const note={record_kind:"unverified_contact_detail",name,email:email||null,phone:phone||null,role,
        identity_confirmed:false,source:"owner_entered",contact_consent_granted:false};
      const previous=await env.DB.prepare("SELECT id FROM customer_relationship_events WHERE customer_id=? AND event_type='customer_updated' AND json_extract(details_json,'$.record_kind')='unverified_contact_detail' AND lower(coalesce(json_extract(details_json,'$.email'),''))=? AND lower(json_extract(details_json,'$.name'))=? LIMIT 1")
       .bind(customerId,email,name.toLowerCase()).first();
      if(previous)return json({ok:true,already_saved:true,linked:false,customer_id:customerId,no_contact_sent:true,message:"These contact details are already saved for identity review."});
      const result=await writeEvent(env,customerId,actor.email,"customer_updated","customer",customerId,note).run();
      if(!result.success)return fail("Contact details could not be saved.",503);
      return json({ok:true,linked:false,pending_identity:true,customer_id:customerId,no_contact_sent:true,
        message:"Contact information saved for this customer. No identity or communication permission was assumed."});
    }

    if(action==="add_property_detail"){
      const address=text(body.address_line,220,true),suburb=text(body.suburb,120,true),
        state=text(body.state,3,true)?.toUpperCase(),postcode=text(body.postcode,4,true),
        name=text(body.property_name,160)||"",relationship=text(body.relationship,40,true)||"service_location";
      if(!address||!suburb||!state||!states.has(state)||!postcode||!/^\d{4}$/.test(postcode)||
        !validText(address,220)||!validText(suburb,120)||!validText(name,160)||
        !propertyRelationships.has(relationship))return fail("Enter the property's street address, suburb, state and postcode.",400);
      const matches=await env.DB.prepare(`SELECT p.id FROM properties p JOIN customer_contacts cc ON cc.person_id=p.person_id
       WHERE cc.customer_id=? AND lower(trim(coalesce(p.address_line,'')))=lower(?)
         AND lower(trim(coalesce(p.suburb,'')))=lower(?) AND p.state=? AND p.postcode=?
       LIMIT 2`).bind(customerId,address,suburb,state,postcode).all<any>();
      if((matches.results||[]).length===1){
        const propertyId=matches.results![0].id;
        const exists=await env.DB.prepare("SELECT property_id FROM customer_properties WHERE customer_id=? AND property_id=?").bind(customerId,propertyId).first();
        if(exists)return json({ok:true,already_linked:true,linked:true,property_id:propertyId,customer_id:customerId,no_contact_sent:true});
        const at=new Date().toISOString();
        const rows=await env.DB.batch([
         env.DB.prepare("INSERT OR IGNORE INTO customer_properties(customer_id,property_id,relationship,is_primary,created_by,created_at) VALUES(?,?,?,0,?,?)")
          .bind(customerId,propertyId,relationship,actor.email,at),
         writeEvent(env,customerId,actor.email,"property_linked","property",propertyId,
          {relationship,source:"owner_entered_exact_address_existing_customer_contact",automatically_linked:true})
        ]);
        if(changes(rows[0])===1&&changes(rows[1])===1)return json({ok:true,linked:true,property_id:propertyId,customer_id:customerId,no_contact_sent:true});
      }
      const note={record_kind:"unverified_property_detail",property_name:name||null,address_line:address,suburb,state,postcode,relationship,
       identity_confirmed:false,source:"owner_entered",contact_consent_granted:false};
      const previous=await env.DB.prepare("SELECT id FROM customer_relationship_events WHERE customer_id=? AND event_type='customer_updated' AND json_extract(details_json,'$.record_kind')='unverified_property_detail' AND lower(json_extract(details_json,'$.address_line'))=lower(?) AND lower(json_extract(details_json,'$.suburb'))=lower(?) AND json_extract(details_json,'$.state')=? AND json_extract(details_json,'$.postcode')=? LIMIT 1")
       .bind(customerId,address,suburb,state,postcode).first();
      if(previous)return json({ok:true,already_saved:true,linked:false,customer_id:customerId,no_contact_sent:true,message:"This location is already recorded for relationship review."});
      const result=await writeEvent(env,customerId,actor.email,"customer_updated","customer",customerId,note).run();
      if(!result.success)return fail("Property details could not be saved.",503);
      return json({ok:true,linked:false,pending_identity:true,customer_id:customerId,no_contact_sent:true,
       message:"Property noted for this customer. It was not linked to another person's property without verification."});
    }

    // Corrections are explicit, audited and never delete people, properties,
    // their consent/suppression, an active project or the underlying history.
    if(action==="unlink_contact"||action==="unlink_property"){
      const isContact=action==="unlink_contact";
      const recordId=text(isContact?body.person_id:body.property_id,200,true);
      if(!recordId||body.confirmed!==true)return fail("Confirm the exact relationship before correcting the link.",400);
      const table=isContact?"customer_contacts":"customer_properties";
      const col=isContact?"person_id":"property_id";
      const linked=await env.DB.prepare("SELECT "+col+" AS id,is_primary FROM "+table+" WHERE customer_id=? AND "+col+"=? LIMIT 1").bind(customerId,recordId).first<any>();
      if(!linked)return fail("That relationship is not currently linked to this customer.",409);
      if(Number(linked.is_primary)===1)return fail("Choose another primary relationship before disconnecting this one. A primary customer contact or site cannot be silently removed.",409);
      // Do not break any existing project, enquiry, installer evidence or a recorded owner decision.
      const referenced=await env.DB.prepare("SELECT id FROM opportunities WHERE customer_id=? AND "+col+"=? LIMIT 1").bind(customerId,recordId).first();
      if(referenced)return fail("This relationship is in use by a project. Open the project and correct it before unlinking.",409);
      const rows=await env.DB.batch([
        env.DB.prepare("DELETE FROM "+table+" WHERE customer_id=? AND "+col+"=? AND is_primary=0").bind(customerId,recordId),
        writeEvent(env,customerId,actor.email,"customer_updated","customer",customerId,{
          record_kind:"relationship_correction",action:"unlinked",relation_type:isContact?"contact":"property",
          record_id:recordId,owner_confirmed:true,source:"owner_manual_correction",records_not_deleted:true})
      ]);
      if(changes(rows[0])!==1||changes(rows[1])!==1)return fail("The relationship correction was not confirmed. Refresh before retrying.",409);
      return json({ok:true,unlinked:true,customer_id:customerId,no_customer_data_deleted:true,
        no_contact_sent:true,message:"The incorrect link was disconnected. Original people, properties and history remain intact."});
    }

    if (action === "create_repeat_opportunity") {
      const interest = text(body.interest, 160, true);
      const nextAction = text(body.next_action, 200, true);
      const propertyId = body.property_id ? text(body.property_id, 200, true) : null;
      if (!interest || !nextAction || (body.property_id && !propertyId)) return fail("Provide the opportunity interest, next owner action and a valid property if applicable.", 400);
      const primary = await env.DB.prepare(`SELECT person_id FROM customer_contacts WHERE customer_id=? AND is_primary=1`).bind(customerId).first<{ person_id: string }>();
      if (!primary) return fail("Choose a primary contact before opening another opportunity.", 409);
      if (propertyId) {
        const link = await env.DB.prepare(`SELECT property_id FROM customer_properties WHERE customer_id=? AND property_id=?`).bind(customerId, propertyId).first();
        if (!link) return fail("Link the property to this customer before creating its opportunity.", 409);
      }
      const nearDuplicate=await env.DB.prepare("SELECT id FROM opportunities WHERE customer_id=? AND lower(trim(interest))=lower(?) AND coalesce(property_id,'')=coalesce(?,'') AND next_action=? AND datetime(created_at)>=datetime('now','-10 minutes') LIMIT 1")
       .bind(customerId,interest,propertyId,nextAction).first();
      if(nearDuplicate)return fail("This same project was just saved. Open the existing opportunity instead of creating another.",409);
      const opportunityId = id(), at = new Date().toISOString();
      const statements = [env.DB.prepare(`INSERT INTO opportunities
        (id,person_id,customer_id,property_id,interest,stage,next_action,next_action_at,created_at,updated_at)
        VALUES (?,?,?,?,?,'awaiting_owner_review',?,?,?,?)`)
        .bind(opportunityId, primary.person_id, customerId, propertyId, interest, nextAction, at, at, at)];
      if (propertyId) statements.push(env.DB.prepare(`INSERT OR IGNORE INTO opportunity_properties (opportunity_id,property_id,sort_order) VALUES (?,?,0)`).bind(opportunityId, propertyId));
      statements.push(writeEvent(env, customerId, actor.email, "repeat_opportunity_created", "opportunity", opportunityId, { property_id: propertyId, interest }));
      const result = await env.DB.batch(statements);
      if (changes(result[0]) !== 1 || changes(result[result.length - 1]) !== 1) return fail("Opportunity could not be saved.", 409);
      return json({ ok: true, customer_id: customerId, opportunity_id: opportunityId, stage: "awaiting_owner_review" }, 201);
    }
    return fail("Choose a supported customer relationship action.", 400);
  } catch (error) {
    console.error("Customer relationship update failed", error instanceof Error ? error.message : "unknown_error");
    return fail("Customer relationships could not be updated.", 503);
  }
};

