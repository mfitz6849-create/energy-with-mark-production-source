import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { melbourneDayBounds, melbourneNextDayBounds } from "./today-summary-policy.mjs";
import { buildTodayPlan } from "./today-plan-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

type RecordRow = { id: string; reference: string; name: string; opportunity_id: string; stage: string; next_action: string | null; next_action_at: string | null };
const ACTIVITY_LABELS: Record<string, string> = {
  customer_email_received: "Customer email received",
  customer_contact_opt_out: "Contact preference updated",
  customer_marketing_unsubscribe: "Marketing unsubscribe recorded",
  customer_discussion_choice: "Customer discussion preference recorded",
  assessment_sent: "Assessment delivery recorded",
  assessment_delivery_accepted: "Assessment delivery accepted by the mail provider",
  consultation_calendar_confirmed: "Customer consultation confirmed in Calendar",
  owner_follow_up_updated: "Next customer action updated",
  owner_task_completed: "Owner-reported task result recorded",
  owner_conversation_logged: "Conversation outcome recorded",
  proposal_lifecycle_recorded: "Proposal event recorded",
  project_milestone_recorded: "Project milestone recorded",
};

async function records(env: Env, sql: string, ...values: string[]) {
  const result = await env.DB.prepare(sql).bind(...values).all<RecordRow>();
  return (result.results ?? []).map(row => ({
    id: row.id,
    reference: row.reference,
    name: row.name,
    opportunity_id: row.opportunity_id,
    stage: row.stage,
    next_action: row.next_action,
    next_action_at: row.next_action_at,
  }));
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!isOwnerApplicationHost(new URL(request.url).hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }
  try {
    const now = new Date();
    const nowIso = now.toISOString();
    const bounds = melbourneDayBounds(now);
    const tomorrow = melbourneNextDayBounds(now);
    const active = `FROM opportunities o JOIN enquiries e ON e.id=(SELECT e2.id FROM enquiries e2
        WHERE e2.opportunity_id=o.id ORDER BY e2.created_at DESC,e2.id LIMIT 1)
      WHERE lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
        AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
        AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'`;
    const results = await Promise.allSettled([
      records(env, `SELECT e.id,e.reference,e.name,o.id AS opportunity_id,o.stage,o.next_action,o.next_action_at FROM enquiries e
        JOIN opportunities o ON o.id=e.opportunity_id WHERE datetime(e.created_at)>=datetime(?) AND datetime(e.created_at)<datetime(?) AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%' ORDER BY e.created_at DESC LIMIT 50`, bounds.start, bounds.end),
      records(env, `SELECT e.id,e.reference,e.name,o.id AS opportunity_id,o.stage,o.next_action,o.next_action_at ${active} ORDER BY o.next_action_at ASC,e.created_at DESC LIMIT 50`),
      records(env, `SELECT e.id,e.reference,e.name,o.id AS opportunity_id,o.stage,o.next_action,o.next_action_at ${active} AND datetime(o.next_action_at)<datetime(?) ORDER BY o.next_action_at ASC LIMIT 50`, nowIso),
      records(env, `SELECT e.id,e.reference,e.name,o.id AS opportunity_id,o.stage,o.next_action,o.next_action_at ${active} AND datetime(o.next_action_at)>=datetime(?) AND datetime(o.next_action_at)<datetime(?) ORDER BY o.next_action_at ASC LIMIT 50`, nowIso, bounds.end),
      records(env, `SELECT e.id,e.reference,e.name,o.id AS opportunity_id,o.stage,o.next_action,o.next_action_at FROM activity_events a
        JOIN enquiries e ON e.id=a.enquiry_id JOIN opportunities o ON o.id=e.opportunity_id
        WHERE a.event_type='proposal_lifecycle_recorded'
          AND json_extract(a.details_json,'$.workflow')='proposal_lifecycle/v1'
          AND json_extract(a.details_json,'$.action')='sent_confirmed'
          AND lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
          AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
        AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
          AND NOT EXISTS (SELECT 1 FROM activity_events newer WHERE newer.enquiry_id=a.enquiry_id
            AND newer.event_type='proposal_lifecycle_recorded'
            AND json_extract(newer.details_json,'$.workflow')='proposal_lifecycle/v1'
            AND json_extract(newer.details_json,'$.action')='sent_confirmed'
            AND json_extract(newer.details_json,'$.opensolar_project_id')=json_extract(a.details_json,'$.opensolar_project_id')
            AND json_extract(newer.details_json,'$.proposal_version')=json_extract(a.details_json,'$.proposal_version')
            AND newer.occurred_at>a.occurred_at)
          AND NOT EXISTS (SELECT 1 FROM activity_events decision WHERE decision.enquiry_id=a.enquiry_id
            AND decision.event_type='project_milestone_recorded'
            AND json_extract(decision.details_json,'$.workflow')='project_milestone/v1'
            AND json_extract(decision.details_json,'$.action')='customer_acceptance_recorded'
            AND json_extract(decision.details_json,'$.opensolar_project_id')=json_extract(a.details_json,'$.opensolar_project_id')
            AND json_extract(decision.details_json,'$.proposal_version')=json_extract(a.details_json,'$.proposal_version')
            AND decision.occurred_at>=a.occurred_at)
        ORDER BY a.occurred_at DESC LIMIT 50`),
      env.DB.prepare(`SELECT COUNT(DISTINCT o.id) AS opportunities,COUNT(DISTINCT o.person_id) AS contacts,
        (SELECT COUNT(DISTINCT site.property_id) FROM (
          SELECT op.property_id FROM opportunity_properties op JOIN opportunities o2 ON o2.id=op.opportunity_id
            JOIN enquiries e2 ON e2.opportunity_id=o2.id
            WHERE op.property_id IS NOT NULL AND lower(e2.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
              AND lower(o2.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
              AND COALESCE(e2.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e2.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
          UNION SELECT o3.property_id FROM opportunities o3 JOIN enquiries e3 ON e3.opportunity_id=o3.id
            WHERE o3.property_id IS NOT NULL AND lower(e3.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
              AND lower(o3.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
              AND COALESCE(e3.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e3.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
        ) site) AS properties
        FROM opportunities o JOIN enquiries e ON e.opportunity_id=o.id
        WHERE lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
          AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
        AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'`).first<{ opportunities: number; contacts: number; properties: number }>(),
      records(env, `SELECT e.id,e.reference,e.name,o.id AS opportunity_id,o.stage,o.next_action,o.next_action_at FROM opportunities o
        JOIN enquiries e ON e.id=(SELECT e2.id FROM enquiries e2 WHERE e2.opportunity_id=o.id ORDER BY e2.created_at DESC,e2.id LIMIT 1)
        WHERE lower(e.status) NOT IN ('closed','closed_not_proceeding','declined','complete')
        AND lower(o.stage) NOT IN ('closed','closed_not_proceeding','declined','complete')
        AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
        AND datetime(o.next_action_at)>=datetime(?) AND datetime(o.next_action_at)<datetime(?)
        ORDER BY o.next_action_at ASC LIMIT 50`, tomorrow.start, tomorrow.end),
      env.DB.prepare(`SELECT e.id,e.reference,e.name,a.event_type,a.occurred_at FROM activity_events a
        JOIN enquiries e ON e.id=a.enquiry_id WHERE datetime(a.occurred_at)>=datetime(?) AND datetime(a.occurred_at)<datetime(?)
        AND a.event_type IN (${Object.keys(ACTIVITY_LABELS).map(() => "?").join(",")})
        AND COALESCE(e.reference,'') NOT LIKE 'EWM-AUDIT-TEST-%' AND COALESCE(e.name,'') NOT LIKE 'EWM-AUDIT-TEST-%'
        ORDER BY a.occurred_at DESC LIMIT 50`)
        .bind(bounds.start, bounds.end, ...Object.keys(ACTIVITY_LABELS)).all<{ id: string; reference: string; name: string; event_type: string; occurred_at: string }>(),
    ]);
    const queryLabels = ["new_enquiries","active_opportunities","overdue_actions","actions_due_today","proposal_decisions","active_counts","tomorrow_actions","activity_today"];
    const source_failures = queryLabels.filter((_,i) => results[i].status !== "fulfilled");
    if (source_failures.length===queryLabels.length) return json({error:"Today's business records are unavailable."},503);
    const values:any[] = results.map((r,i)=>r.status==="fulfilled"?r.value:(i===5?null:i===7?{results:[]}:[]));
    const [newToday, activeOpportunities, overdue, dueToday, waitingDecision, activeCount, tomorrowActions, recordedToday] = values;
    const safeCount=(label:string,items:any[])=>source_failures.includes(label)?null:items.length;
    const activityItems = (recordedToday.results ?? []).map((item:any) => ({
      id: item.id, reference: item.reference, name: item.name, label: ACTIVITY_LABELS[item.event_type], occurred_at: item.occurred_at,
    }));

    return json({
      day: bounds.day,
      source_failures,
      partial: source_failures.length>0,
      ordered_plan: buildTodayPlan({ overdue, newToday, dueToday, active: activeOpportunities }),
      plan_basis: "Suggested order only: overdue customer commitments, new enquiries, actions due today, saved customer actions, then active opportunities without a saved next action. The plan does not move Calendar events or send messages.",
      recorded_activity_today: { day: bounds.day, count: safeCount("activity_today",activityItems), items: activityItems, capped: activityItems.length === 50 },
      actions_due_tomorrow: { day: tomorrow.day, count: safeCount("tomorrow_actions",tomorrowActions), items: tomorrowActions, capped: tomorrowActions.length === 50 },
      new_enquiries_today: { count: safeCount("new_enquiries",newToday), items: newToday, capped: newToday.length === 50 },
      active_contacts: { count: activeCount?Number(activeCount.contacts):null },
      active_properties: { count: activeCount?Number(activeCount.properties):null },
      active_opportunities: { count: activeCount?Number(activeCount.opportunities):null, items: activeOpportunities, capped: activeOpportunities.length === 50 },
      proposals_without_recorded_acceptance: { count: safeCount("proposal_decisions",waitingDecision), items: waitingDecision, capped: waitingDecision.length === 50 },
      overdue_actions: { count: safeCount("overdue_actions",overdue), items: overdue, capped: overdue.length === 50 },
      actions_due_today: { count: safeCount("actions_due_today",dueToday), items: dueToday, capped: dueToday.length === 50 },
      appointments: { status: "unavailable", count: null, reason: "The connected Calendar permission currently exposes busy intervals only; confirmed event details are not available to this workspace." },
    });
  } catch (error) {
    console.error("Today summary failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Today's business summary could not be loaded." }, 503);
  }
};

