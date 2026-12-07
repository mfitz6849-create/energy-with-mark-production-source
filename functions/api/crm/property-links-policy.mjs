const MAX_LINKED_PROPERTIES_PER_OPPORTUNITY = 50;

/** Group canonical CRM property links without treating submitted snapshots as verified records. */
export function groupLinkedProperties(rows, limit = MAX_LINKED_PROPERTIES_PER_OPPORTUNITY) {
  const boundedLimit = Math.max(1, Math.min(MAX_LINKED_PROPERTIES_PER_OPPORTUNITY,
    Number.isFinite(limit) ? Math.floor(limit) : MAX_LINKED_PROPERTIES_PER_OPPORTUNITY));
  const grouped = new Map();
  for (const row of rows ?? []) {
    const opportunityId = typeof row?.opportunity_id === "string" ? row.opportunity_id : "";
    const propertyId = typeof row?.property_id === "string" ? row.property_id : "";
    if (!opportunityId || !propertyId) continue;
    const properties = grouped.get(opportunityId) ?? [];
    if (properties.some(property => property.id === propertyId)) continue;
    if (properties.length >= boundedLimit) continue;
    properties.push({
      id: propertyId,
      property_type: row.property_type ?? null,
      property_name: row.property_name ?? null,
      address_line: row.address_line ?? null,
      suburb: row.suburb ?? null,
      state: row.state ?? null,
      postcode: row.postcode ?? null,
      match_status: row.match_status ?? "unverified",
    });
    grouped.set(opportunityId, properties);
  }
  return grouped;
}
