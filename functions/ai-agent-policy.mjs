// One bounded agent management team, using authoritative CRM workflows.
// Three native scheduled agents coordinate all ten specialists via the existing Worker and CRM. Model inference remains gated until free limits and provider operation are verified.
export const AGENT_ROLES=Object.freeze([{"id":"business-manager","name":"AI Business Manager","purpose":"Plan priorities, assign existing work and surface exceptions","entry":"/crm/","execution":"native_scheduled_operational_review","evidence":"Native Today and reviewed specialist work"},{"id":"sales-growth","name":"Sales & Growth","purpose":"Research Australia-wide prospects and review lawful contact evidence","entry":"/crm/acquisition/","execution":"native_hourly_opportunity_scoring","evidence":"Existing national research task; no automated CRM send"},{"id":"customer-service","name":"Customer Service","purpose":"Review enquiries, Lark Inbox/Sent and appointments","entry":"/crm/communications/","execution":"native_customer_triage_and_existing_lark_operations","evidence":"No email or booking without the existing permissions"},{"id":"energy-assessment","name":"Energy Assessment","purpose":"Check bills, data gaps and customer-ready assessment drafts","entry":"/crm/","execution":"native_quality_review_and_approved_report_delivery","evidence":"Owner review and exact PDF approval mandatory"},{"id":"proposal-installation","name":"Proposals & Installation","purpose":"Prepare OpenSolar, acceptance, Class A handover and aftercare","entry":"/crm/proposals/","execution":"native_proposal_and_handover_followthrough","evidence":"Class A retains design/installation/payment authority"},{"id":"marketing-creative","name":"Marketing & Creative","purpose":"Coordinate sourced content, hourly visuals/video and exact publishing approval","entry":"/crm/social/","execution":"native_social_queue_with_existing_approved_publishing","evidence":"Two existing creative tasks; actual publication unverified"},{"id":"knowledge-research","name":"Knowledge & Research","purpose":"Maintain historical V5 corpus and current evidence","entry":"/crm/library/","execution":"native_shared_knowledge_freshness_checks","evidence":"Historical entries are not current verified claims"},{"id":"finance-performance","name":"Finance & Performance","purpose":"Review genuine business KPIs and documented commission milestones","entry":"/crm/","execution":"native_commission_evidence_triage","evidence":"No verified bank or commission provider connection"},{"id":"system-steward","name":"System Steward & Compliance","purpose":"Review releases, security, provider failures, backups and no-cost limits","entry":"/crm/release/","execution":"native_provider_monitoring_and_recovery","evidence":"No schema or risky production writes from AI queue"},{"id":"website-visibility","name":"Website & AI Search Visibility","purpose":"Improve Google/Bing/AI search visibility and qualified enquiries","entry":"/learn/","execution":"native_website_availability_and_grant_monitoring","evidence":"Existing Monday task; visibility metrics not yet connected"}]);
const CLOSED=new Set(["closed","closed_not_proceeding","declined","complete"]);
export const AGENT_SOURCES=Object.freeze(["customers","assessments","social","prospects","knowledge","mail","proposals","finance","website","integrations"]);
const validDate=s=>{const d=Date.parse(String(s||""));return Number.isFinite(d)?new Date(d).toISOString():null};
const key=s=>String(s||"").slice(0,130);
const syntheticAuditRecord=row=>[row?.reference,row?.name].some(value=>/EWM-AUDIT-TEST-[0-9]+/i.test(String(value||"")));
export function prepareAgentBrief(task,now=new Date()){
 if(!task||!AGENT_ROLES.some(r=>r.id===task.agent))return null;
 return {schema:"ewm-internal-ai-agent-brief-v1",prepared_at:now.toISOString(),
   agent:task.agent,topic:task.title,workstream:task.source,priority:task.priority,
   instructions:task.detail,case_context:"Open the owner-authenticated CRM record for sensitive details. This brief deliberately excludes identities and bill information.",
   permitted:["research","draft_internal_recommendation","identify_evidence_gaps"],
   prohibited:["contact_customer","publish","change_calendar","accept_proposal","approve_pricing","spend","change_contact_consent"],
   evidence:"Draft only; return for owner and native-workflow validation. No CRM/provider execution is implied."};
}
export function buildAgentOperations(sources,now=new Date()){
 const nowIso=now.toISOString(),tasks=[],sourceState={},sourceFailures=[];
 const push=(agent,source,id,title,detail,priority,href,approval,due=null)=>{
  const safe=key(id);if(!safe)return;
  tasks.push({id:source+":"+safe,agent,source,source_id:safe,title,detail,priority,href,
    due_at:validDate(due),observed_at:nowIso,approval,
    status:"suggested_not_executed",executor:"open_native_workflow_or_owner_assisted_ChatGPT",
    external_action_authorized:false});
 };
 for(const source of AGENT_SOURCES){
  const data=sources?.[source];
  if(!data?.ok){
   sourceState[source]="unavailable";sourceFailures.push(source);
   // Website and held creative-source monitoring belong to the existing
   // scheduled agents; a routine read failure is not Mark's daily job.
   if(source==="knowledge"||source==="website")continue;
   push("system-steward","diagnostics",source,"Investigate unavailable "+source+" evidence",
     "The source could not be read. Confirm the correct Production database, table migration and access without modifying records or assuming zero work.",
     2,"/crm/release/","read_only_owner_diagnostic");
   continue
  }
  sourceState[source]=data.truncated?"partial_capped":"read_success";
  if(source==="social"){
   const rows=data.rows||[];
   const pending=rows.filter(row=>row.status==="pending_owner_approval");
   const followup=rows.filter(row=>row.status!=="pending_owner_approval");
   for(const row of pending){
    push("marketing-creative",source,row.id,"Review exact social batch",
      "Check current research, rights, exact media, accounts, timing and owner approval.",3,
      "/crm/social/","owner_exact_content_approval",row.created_at);
   }
   if(followup.length){
    const approved=followup.filter(row=>row.status==="approved_pending_handoff"||row.status==="handoff_pending").length;
    const reconciliation=sources?.social_reconciliation;
    const needsReconciliation=reconciliation?.verified!==true||
     Number(reconciliation.schedules_awaiting_provider_readback||0)>0||
     Number(reconciliation.published_reports_unverified||0)>0||
     Number(reconciliation.schedules_past_time_without_publication_confirmation||0)>0;
    if(needsReconciliation){
     const receiptDetail=reconciliation?.verified===true?
      Number(reconciliation.raw_receipt_records||0)+" raw Work receipt record(s) represent "+
      Number(reconciliation.unique_scheduled_posts||0)+" unique scheduled post(s); "+
      Number(reconciliation.provider_confirmed_schedules||0)+" schedule(s) have an exact provider-page readback; "+
      Number(reconciliation.schedules_awaiting_provider_readback||0)+" schedule(s) still need a provider readback; "+
      Number(reconciliation.provider_ids_verified||0)+" provider ID(s) are verified, "+
      Number(reconciliation.owner_reported_ids_unverified||0)+" owner-reported ID(s) remain unverified, "+
      Number(reconciliation.provider_ids_not_supplied||0)+" ID(s) were not supplied; "+
      Number(reconciliation.publications_confirmed||0)+" post(s) are confirmed published and "+
      Number(reconciliation.published_reports_unverified||0)+" publication report(s) need checking.":
      " Social receipt reconciliation is unavailable, so receipt, schedule and publication counts are not verified.";
     push("marketing-creative",source,"reconciliation","Reconcile social provider results",
       "Check the existing Social Work records. "+approved+" approved handoff(s) remain. "+receiptDetail+
       " A confirmed schedule is not a confirmed publication; do not reschedule an exact provider match.",2,
      "/crm/social/#view=work","provider_confirmation",followup[0]?.created_at);
    }
   }
   continue;
  }
  for(const row of data.rows||[]){
   if((source==="customers"||source==="assessments")&&syntheticAuditRecord(row))continue;
   const id=key(row.id);if(!id)continue;
   if(source==="customers"){
    if(CLOSED.has(String(row.status||"").toLowerCase())||CLOSED.has(String(row.stage||"").toLowerCase()))continue;
    const overdue=validDate(row.next_action_at)&&validDate(row.next_action_at)<nowIso;
    push("customer-service",source,id,overdue?"Overdue customer commitment":"Review saved customer action",
      "Check the saved CRM task, identity and contact preferences before any correspondence.",overdue?0:row.status==="new"?1:2,
      "/crm/?focus_enquiry="+encodeURIComponent(id)+"#crm-enquiry-"+encodeURIComponent(id),
      "existing_customer_contact_rules",row.next_action_at);
   }else if(source==="assessments"){
    const enquiry=key(row.enquiry_id);
    // All phases before an assessment is delivered: bill received, facts checked,
    // ChatGPT handoff, returned PDF, revision and approved delivery follow-up.
    // A test artefact is never presented as a real customer PDF.
    const synthetic=Number(row.synthetic_report)===1;
    const report=String(row.report_status||"").toLowerCase();
    const checked=Number(row.owner_checked_facts)>0;
    const handoff=Number(row.handoff_prepared)>0;
    const bills=Number(row.bill_count)>0;
    let title="Review electricity bill and verify figures";
    let detail="Open the original energy bill and check meter, tariff, usage and all pages before preparing any customer-facing estimate.";
    let approval="owner_source_bill_review",priority=2;
    if(synthetic){
     title="Investigate synthetic assessment held in CRM";
     detail="A test-labelled report is attached to this case. Do not approve, deliver or count it as a real customer outcome.";
     approval="synthetic_report_not_deliverable";priority=1;
    }else if(report==="owner_review"){
     title="Review returned customer assessment PDF";
     detail="Review the real PDF, source bill, calculations, assumptions and exact delivery authorization. A returned draft is not a sent assessment.";
     approval="owner_pdf_and_send_approval";priority=1;
    }else if(report==="rejected"){
     title="Prepare revised customer assessment";
     detail="Use the owner's revision notes and original bill evidence; return a corrected PDF and matching manifest. Do not send the rejected file.";
     approval="owner_revised_report_review";priority=2;
    }else if(report==="approved"){
     title="Reconcile approved assessment delivery";
     detail="Confirm the matching delivery queue and exact Lark Sent-folder receipt before claiming a customer received the report. Do not resend blindly.";
     approval="provider_delivery_confirmation";priority=1;
    }else if(handoff){
     title="Complete ChatGPT assessment draft and return files";
     detail="Prepare the privacy-minimised assessment PDF and matching return manifest, then submit through the existing owner review flow.";
     approval="owner_returned_report_review";priority=2;
    }else if(checked){
     title="Prepare assessment from owner-checked bill facts";
     detail="Use the verified source readings for a privacy-minimised ChatGPT handoff, with savings, cost and rebate estimates clearly qualified.";
     approval="owner_draft_review";priority=2;
    }else if(!bills)continue;
    push("energy-assessment",source,enquiry||id,title,detail,priority,
      "/crm/?focus_enquiry="+encodeURIComponent(enquiry)+"#crm-enquiry-"+encodeURIComponent(enquiry),
      approval,row.created_at);
   }else if(source==="prospects"){
    // Research qualification, public-source checks and contact discovery are
    // delegated to the research programme. Only a real saved draft which
    // requires a recipient-specific decision belongs in the owner's day.
    if(row.status!=="awaiting_owner_review")continue;
    push("sales-growth",source,id,"Review a prepared outreach draft",
      "An unsent draft exists. Check the actual recipient, consent evidence, suppression, sender and exact message before a separate send decision.",3,
      "/crm/acquisition/#view=campaigns","owner_outreach_draft_review");
   }else if(source==="knowledge"){
    // Held source metadata is creative-team preparation, not owner approval.
    // The owner is only asked once a complete, verified media batch exists.
    continue;
   }else if(source==="mail"){
    push("customer-service",source,id,"Review unlinked inbound message",
      "Resolve identity and relevance before linking to a customer or composing a response.",1,
      "/crm/communications/","identity_and_provider_check",row.received_at);
   }else if(source==="proposals"){
    push("proposal-installation",source,id,"Review sent proposal awaiting decision",
      "A CRM proposal-send milestone was recorded without matched acceptance evidence. Confirm provider status, genuine customer outcome and the correct follow-up; do not assume acceptance.",
      2,"/crm/proposals/","provider_and_customer_readback",row.created_at);
   }else if(source==="finance"){
    push("finance-performance",source,id,"Review installation and commission evidence",
      "A recorded installation/payment milestone needs reconciliation against Class A evidence. This does not establish a commission due or paid.",
      3,"/crm/","owner_verified_payment_and_commission_evidence",row.created_at);
   }else if(source==="website"){
    // Scheduled Website & Search Agent owns routine analytics, site research
    // and optimization. Anonymous counters are not an owner action.
    continue;
   }else if(source==="integrations"){
    const status=String(row.status||"not_connected").toLowerCase(),error=String(row.last_error_code||"").trim();
    const synced=validDate(row.last_synced_at),stale=row.id==="lark-mail"&&(!synced||Date.parse(synced)<now.getTime()-48*3600000);
    const ready=row.ready_for_attempt===true,booking=row.id!=="google-calendar"||row.ready_for_booking_attempt===true;
    if(status!=="connected"||!ready||!booking||error||stale){
     const safeReason=String(row.readiness_reason||"Recorded OAuth permissions or configuration need checking.").slice(0,190);
     push("system-steward",source,id,"Check "+(row.id==="lark-mail"?"Lark Mail":"Google Calendar")+" connection and permission evidence",
      "Recorded connection state: "+status+". "+safeReason+
      (!booking?" Consultation booking permission is not ready.":"")+
      (error?" A recorded error code needs review.":"")+
      (stale?" Lark last successful sync is absent or older than 48 hours.":"")+
      " Verify a real provider response before treating the integration as working; do not trigger a customer action from this diagnostic.",
      1,row.id==="lark-mail"?"/crm/communications/":"/crm/",
      "credential_and_provider_confirmation");
    }
   }
  }
 }
 tasks.sort((a,b)=>a.priority-b.priority||(a.due_at||"~").localeCompare(b.due_at||"~")||a.id.localeCompare(b.id));
 const agents=AGENT_ROLES.map(role=>({...role,suggested_work_count:tasks.filter(t=>t.agent===role.id).length,
  proof:"role_configured_source_or_provider_execution_must_be_verified_separately"}));
 return {observed_at:nowIso,agents,queue:tasks,source_state:sourceState,source_failures:sourceFailures,
  // Only capped sources containing genuine owner work affect Today's coverage.
  // Large research and held-source catalogs are not decision queues.
  queue_capped:["customers","assessments","social","prospects","mail","proposals","finance","integrations"]
    .some(source=>sourceState[source]==="partial_capped"),
  summary:{suggested:tasks.length,urgent:tasks.filter(t=>t.priority===0).length,
   review_or_provider_gate:tasks.filter(t=>t.approval!=="internal_review_only").length,unavailable_sources:sourceFailures.length,
   visibility_source:sourceState.website||"unavailable",integration_source:sourceState.integrations||"unavailable"},
  execution:{customer_sends:0,calendar_writes:0,posts:0,crm_writes:0,api_charges:0,
   no_background_model_claim:true,source:"read_only_native_crm_data"}};
}

