import { requireOwner, type Env } from "../_auth";
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "private, no-store" } });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const owner = await requireOwner(request, env);
  if (!owner) return json({ error: "Sign in as the business owner to access the CRM." }, 403);
  try {
    const results = await env.DB.prepare(`
      SELECT e.id, e.reference, e.name, e.email, e.phone, e.interest, e.postcode,
        e.message, e.status, e.identity_review_required, e.contact_consent, e.created_at,
        p.do_not_contact, o.next_action, o.next_action_at, o.stage
      FROM enquiries e
      JOIN people p ON p.id = e.person_id
      JOIN opportunities o ON o.id = e.opportunity_id
      ORDER BY e.created_at DESC LIMIT 100
    `).all<{ id: string }>();
    const ids = results.results.map(item => item.id);
    const events = ids.length
      ? await env.DB.prepare(`SELECT id, enquiry_id, event_type, summary, occurred_at FROM activity_events WHERE enquiry_id IN (${ids.map(() => "?").join(",")}) ORDER BY occurred_at DESC LIMIT 500`).bind(...ids).all()
      : { results: [] };
    const byEnquiry = new Map<string, unknown[]>();
    for (const event of events.results) {
      const key = String(event.enquiry_id);
      byEnquiry.set(key, [...(byEnquiry.get(key) ?? []), event]);
    }
    const items = results.results.map(item => ({ ...item, timeline: byEnquiry.get(item.id) ?? [] }));
    return json({ owner: owner.email, total: items.length, items });
  } catch (error) {
    console.error("CRM read failed", error);
    return json({ error: "The CRM database is not ready." }, 503);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const owner = await requireOwner(request, env);
  if (!owner) return json({ error: "Sign in as the business owner to update the CRM." }, 403);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "The CRM update must come from the owner workspace." }, 403);
  try {
    const body = await request.json() as { id?: string; status?: string; next_action?: string; next_action_at?: string; note?: string; do_not_contact?: boolean };
    if (!body.id) return json({ error: "Choose a valid enquiry." }, 400);
    if (body.status !== undefined && !["new", "reviewing", "contacted", "closed"].includes(body.status)) return json({ error: "Choose a valid enquiry status." }, 400);
    if (body.next_action !== undefined && (typeof body.next_action !== "string" || body.next_action.trim().length > 180)) return json({ error: "The follow-up step must be 180 characters or fewer." }, 400);
    if (body.next_action_at !== undefined && (typeof body.next_action_at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(body.next_action_at) || Number.isNaN(Date.parse(body.next_action_at)))) return json({ error: "Choose a valid follow-up date and time." }, 400);
    if (body.note !== undefined && (typeof body.note !== "string" || !body.note.trim() || body.note.trim().length > 1000)) return json({ error: "An owner note is required and must be 1,000 characters or fewer." }, 400);
    if (body.do_not_contact !== undefined && typeof body.do_not_contact !== "boolean") return json({ error: "Choose a valid contact restriction." }, 400);
    if (body.status === undefined && body.next_action === undefined && body.next_action_at === undefined && body.note === undefined && body.do_not_contact === undefined) return json({ error: "There are no changes to save." }, 400);
    const current = await env.DB.prepare(`SELECT e.id, e.person_id, e.opportunity_id, e.status, e.contact_consent, p.do_not_contact, o.next_action, o.next_action_at FROM enquiries e JOIN people p ON p.id = e.person_id JOIN opportunities o ON o.id = e.opportunity_id WHERE e.id = ?`).bind(body.id).first<{ id: string; person_id: string; opportunity_id: string; status: string; contact_consent: number; do_not_contact: number; next_action: string; next_action_at: string }>();
    if (!current) return json({ error: "Enquiry not found." }, 404);
    const restricted = body.do_not_contact ?? Boolean(current.do_not_contact);
    if (body.status === "contacted" && current.status !== "contacted" && (restricted || current.contact_consent !== 1)) return json({ error: restricted ? "This person is marked Do not contact. Clear the restriction only after recording the required owner decision." : "The customer has not granted service-contact permission." }, 409);
    if (current.do_not_contact && body.do_not_contact === false && !body.note?.trim()) return json({ error: "Add the reason for clearing this contact restriction in the owner note." }, 409);
    const statements: D1PreparedStatement[] = [];
    const addEvent = (type: string, summary: string, details: Record<string, unknown>) => statements.push(env.DB.prepare("INSERT INTO activity_events (id, enquiry_id, opportunity_id, event_type, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), body.id, current.opportunity_id, type, summary, JSON.stringify({ ...details, owner: owner.email })));
    if (body.status !== undefined && body.status !== current.status) {
      statements.push(env.DB.prepare("UPDATE enquiries SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(body.status, body.id));
      statements.push(env.DB.prepare("UPDATE opportunities SET stage = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(body.status, current.opportunity_id));
      addEvent("status_changed", `Enquiry status changed to ${body.status}`, { priorStatus: current.status, status: body.status });
    }
    if (body.do_not_contact !== undefined && body.do_not_contact !== Boolean(current.do_not_contact)) {
      statements.push(env.DB.prepare("UPDATE people SET do_not_contact = ? WHERE id = ?").bind(body.do_not_contact ? 1 : 0, current.person_id));
      addEvent("contact_restriction_changed", body.do_not_contact ? "Do not contact restriction applied" : "Do not contact restriction cleared by owner", { restricted: body.do_not_contact });
    }
    if (body.next_action !== undefined || body.next_action_at !== undefined) {
      const action = body.next_action?.trim() ?? current.next_action;
      const due = body.next_action_at ?? current.next_action_at;
      statements.push(env.DB.prepare("UPDATE opportunities SET next_action = ?, next_action_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(action, due, current.opportunity_id));
      if (action !== current.next_action || due !== current.next_action_at) addEvent("follow_up_updated", `Follow-up set: ${action}`, { priorAction: current.next_action, priorDue: current.next_action_at, action, dueLocal: due });
    }
    if (body.note !== undefined) addEvent("owner_note", "Owner note added", { note: body.note.trim() });
    if (statements.length) await env.DB.batch(statements);
    return json({ ok: true });
  } catch (error) {
    console.error("CRM update failed", error);
    return json({ error: "The update could not be saved." }, 503);
  }
};
