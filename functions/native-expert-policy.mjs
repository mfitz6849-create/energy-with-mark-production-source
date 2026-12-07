// Owner mandate: specialists act within existing workflows; only material exceptions go to Today.
export const EWM_DEPARTMENTS=Object.freeze([
 {id:"business_manager",label:"AI Business Manager",authority:"prioritise, delegate and verify",section:"/crm/today/"},
 {id:"sales_growth",label:"Sales & Growth",authority:"choose sectors, research, qualify and draft unsent campaigns",section:"/crm/acquisition/"},
 {id:"customer_service",label:"Customer Service",authority:"triage inbound enquiries and maintain scheduled follow-ups",section:"/crm/communications/"},
 {id:"energy_assessment",label:"Energy Assessment",authority:"screen bills, correct internal data, prepare reports",section:"/crm/customers/"},
 {id:"proposals_installation",label:"Proposals & Installation",authority:"prepare and track proposals, handovers and aftercare",section:"/crm/proposals/"},
 {id:"marketing",label:"Marketing & Creative",authority:"prepare approved-content batches and monitor publishing",section:"/crm/social/"},
 {id:"knowledge_research",label:"Knowledge & Research",authority:"verify sourced claims and maintain the shared Knowledge Hub",section:"/crm/library/"},
 {id:"finance_performance",label:"Finance & Performance",authority:"analyse performance and reconcile evidence for commission reviews",section:"/crm/performance/"},
 {id:"system_steward",label:"System Steward",authority:"monitor provider health, failures, security and cost limits",section:"/crm/release/"},
 {id:"website_search",label:"Website & AI Search",authority:"monitor indexability, search visibility and web content accuracy",section:"/crm/agents/"}
]);
export function agentActionRisk(action){
 if(["read_crm","research_public","rank_opportunities","create_internal_job","prepare_draft",
  "update_knowledge_hub","close_resolved_internal_job","check_site_health","report_provider_health"].includes(action))
  return {level:"routine",owner_approval:false};
 if(["send_approved_campaign","publish_approved_social","send_approved_assessment","send_scheduled_followup"].includes(action))
  return {level:"conditional",owner_approval:false,require:"current bounded owner approval, specific legal/channel checks, real provider confirmation"};
 return {level:"major",owner_approval:true,require:"explicit owner decision before financial commitment, new campaign, unapproved public claims, legal exceptions or changed customer agreement"};
}
export function agentDecisionLabel(status){
 return status==="waiting_owner"?"Your decision":status==="delegated"?"Agent handling":"Recorded";
}