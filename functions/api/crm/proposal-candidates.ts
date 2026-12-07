import { requireOwner, type Env } from "../../_auth";
import { proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!proposalReadinessHostAllowed(new URL(request.url).hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }
  try {
    const result = await env.DB.prepare(`
      SELECT e.id, e.reference, e.name, e.interest, e.status, e.created_at,
             o.stage, o.next_action_at
      FROM enquiries e
      JOIN opportunities o ON o.id=e.opportunity_id
      WHERE lower(e.status) NOT IN ('closed', 'closed_not_proceeding', 'declined', 'complete')
      ORDER BY o.next_action_at ASC, e.created_at DESC
      LIMIT 100
    `).all<{
      id: string; reference: string; name: string; interest: string; status: string;
      created_at: string; stage: string; next_action_at: string;
    }>();
    return json({ items: result.results ?? [] });
  } catch (error) {
    console.error("Proposal candidate read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Proposal candidates could not be loaded." }, 503);
  }
};
