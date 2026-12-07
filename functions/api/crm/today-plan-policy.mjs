const MAX_PLAN_ITEMS = 8;

/**
 * Build an owner-facing order from existing CRM obligations. This only ranks
 * work; it never changes task dates, calendar events, consent, or message state.
 */
export function buildTodayPlan({ overdue = [], newToday = [], dueToday = [], active = [] }, limit = MAX_PLAN_ITEMS) {
  const savedActions = active.filter(record => record?.next_action || record?.next_action_at);
  const unplanned = active.filter(record => !record?.next_action && !record?.next_action_at);
  const groups = [
    ["urgent", "Overdue customer commitment", overdue],
    ["new", "Review new enquiry", newToday],
    ["due", "Customer follow-up due today", dueToday],
    ["scheduled", "Next scheduled customer action", savedActions],
    ["unplanned", "Choose a next action for an active opportunity", unplanned],
  ];
  const seen = new Set();
  const allItems = [];

  for (const [priority, reason, records] of groups) {
    for (const record of records) {
      const key = record?.opportunity_id || record?.id;
      if (!record?.id || !key || seen.has(key)) continue;
      seen.add(key);
      allItems.push({
        id: record.id,
        opportunity_id: record.opportunity_id || null,
        reference: record.reference,
        name: record.name || "Customer",
        priority,
        reason: priority === "scheduled" && !record.next_action ? "Set a customer next action" : reason,
        action: record.next_action || (priority === "new" ? "Review the new enquiry" : priority === "scheduled" ? "Choose the next customer action" : priority === "unplanned" ? "Set the next customer action" : "Review the customer record"),
        scheduled_at: record.next_action_at || null,
        saved_action: Boolean(record.next_action && record.next_action_at),
        saved_action_text: record.next_action || null,
      });
    }
  }
  const boundedLimit = Math.max(1, Math.min(MAX_PLAN_ITEMS, Number.isFinite(limit) ? Math.floor(limit) : MAX_PLAN_ITEMS));
  return { items: allItems.slice(0, boundedLimit), capped: allItems.length > boundedLimit };
}
