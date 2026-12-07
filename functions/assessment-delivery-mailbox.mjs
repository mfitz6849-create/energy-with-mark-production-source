// Read-only mailbox capability gate shared by assessment readiness and approval.
// Secret presence alone is not evidence of a working Lark connection or send grant.
export function assessmentMailboxCapability(connection, appSecretPresent) {
  if (!appSecretPresent) return {ready:false, reason:"mailbox_app_not_configured"};
  if (!connection || connection.status !== "connected")
    return {ready:false, reason:"mailbox_not_connected"};
  const scopes = typeof connection.granted_scopes === "string"
    ? connection.granted_scopes.split(/\s+/) : [];
  if (!scopes.includes("mail:user_mailbox.message:send"))
    return {ready:false, reason:"send_scope_missing"};
  return {ready:true, reason:null};
}
export async function readAssessmentDeliveryMailbox(env) {
  if (!env?.LARK_APP_SECRET) return assessmentMailboxCapability(null,false);
  try {
    const connection = await env.DB.prepare(
      "SELECT status,granted_scopes FROM lark_mail_connection WHERE id=1 LIMIT 1"
    ).first();
    return assessmentMailboxCapability(connection,true);
  } catch {
    return {ready:false, reason:"mailbox_capability_unavailable"};
  }
}
