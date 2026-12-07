import { requireOwner, type Env } from "../../_auth";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const owner = await requireOwner(request, env);
  if (!owner) return Response.json({ error: "Sign in as the business owner to export CRM records." }, { status: 403 });

  try {
    const [people, opportunities, enquiries, activityEvents] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM people ORDER BY created_at, id"),
      env.DB.prepare("SELECT * FROM opportunities ORDER BY created_at, id"),
      env.DB.prepare("SELECT * FROM enquiries ORDER BY created_at, id"),
      env.DB.prepare("SELECT * FROM activity_events ORDER BY occurred_at, id"),
    ]);
    const exportedAt = new Date().toISOString();
    const payload = {
      format: "energy-with-mark-crm-backup-v1",
      exportedAt,
      exportedBy: owner.email,
      scope: "All current CRM people, opportunities, enquiries, contact restrictions and activity history. This export contains contact details and must be stored privately.",
      tables: {
        people: people.results,
        opportunities: opportunities.results,
        enquiries: enquiries.results,
        activityEvents: activityEvents.results,
      },
    };
    const date = exportedAt.slice(0, 10);
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="ewm-crm-backup-${date}.json"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("CRM backup failed", error);
    return Response.json({ error: "The CRM backup could not be generated." }, { status: 503, headers: { "cache-control": "private, no-store" } });
  }
};
