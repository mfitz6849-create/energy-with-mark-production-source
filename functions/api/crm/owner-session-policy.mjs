const ownerReturnPaths = new Set(["/crm/", "/crm/customers/", "/crm/acquisition/", "/crm/library/", "/crm/social/", "/crm/agents/", "/crm/proposals/", "/crm/communications/", "/crm/performance/", "/crm/setup/", "/crm/preview-report-test", "/crm/preview-assessment-test"]);

export function ownerReturnPath(value) {
  return typeof value === "string" && ownerReturnPaths.has(value) ? value : "/crm/";
}
