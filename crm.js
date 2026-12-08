const statusNode = document.querySelector("#crm-status");
const listNode = document.querySelector("#crm-list");
const searchNode = document.querySelector("#crm-search");
const todayDateNode = document.querySelector("#today-date");
const todayNextNode = document.querySelector("#today-next");
const todayMetricsNode = document.querySelector("#today-metrics");
const todayListNode = document.querySelector("#today-list");
const growthPeriodNode = document.querySelector("#growth-period");
const growthFreshnessNode = document.querySelector("#growth-freshness");
const growthMetricsNode = document.querySelector("#growth-metrics");
const growthCoverageNode = document.querySelector("#growth-coverage");
const calendarStatusNode = document.querySelector("#calendar-status");
const calendarConnectNode = document.querySelector("#calendar-connect");
const calendarCheckNode = document.querySelector("#calendar-check");
const calendarAvailabilityNode = document.querySelector("#calendar-availability");
const CALENDAR_API_BASE = "https://energywithmark.com.au/api/crm/calendar";
const legacyStatusNode = document.querySelector("#legacy-status");
const legacyListNode = document.querySelector("#legacy-list");
let enquiries = [];
let legacyRecords = [];

const progressLabels = {
  bill_needed: "Bill still needed",
  bill_received_processing: "Bill received — preparing for review",
  missing_pages: "More pages or details needed",
  identity_or_technical_issue: "Identity or technical detail needs checking",
  assessment_preparing: "Assessment preparation in progress",
  awaiting_owner_review: "Awaiting Mark’s review",
};

const melbourneDay = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit",
});

function crmStoredDate(value) {
  if (value instanceof Date) return value;
  const raw = String(value || "");
  // SQLite CURRENT_TIMESTAMP values are UTC, even when no offset is present.
  return new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)
    ? `${raw.replace(" ", "T")}Z` : raw);
}

function melbourneDayKey(value) {
  const date = crmStoredDate(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(melbourneDay.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function renderLegacyPermissionReview() {
  const blocked = legacyRecords.filter(item =>
    String(item.contact_permission_status || "unknown").toLowerCase() !== "verified" ||
    Number(item.do_not_contact) === 1,
  );
  const reviewable = blocked.filter(item => ["assessment", "proposal"].includes(String(item.stage || "").trim().toLowerCase()))
    .sort((a, b) => {
      const stageOrder = { proposal: 0, assessment: 1 };
      return (stageOrder[String(a.stage || "").trim().toLowerCase()] ?? 2) - (stageOrder[String(b.stage || "").trim().toLowerCase()] ?? 2) ||
        String(a.name || "").localeCompare(String(b.name || ""), "en-AU");
    });
  if (blocked.length) {
    const row = document.createElement("article");
    row.className = "today-task";
    row.append(
      text("span", "Contact blocked", "today-task-state"),
      text("strong", `${blocked.length} retained records need permission review`),
      text("span", "Historical records stay outside the active pipeline. Permission is unknown or do-not-contact is set, so this review queue never sends or schedules a customer message.", "today-task-detail"),
    );
    const link = document.createElement("a");
    link.href = "#legacy-title";
    link.textContent = "Open retained records in CRM";
    row.append(link);
    const archiveLink = document.createElement("a");
    archiveLink.href = "https://drive.google.com/drive/folders/1SVlKiXFPk2lb61JN7y08Gj8NO9_d0Iic";
    archiveLink.target = "_blank";
    archiveLink.rel = "noopener noreferrer";
    archiveLink.textContent = "Open private historical archive";
    row.append(archiveLink);
    todayListNode.append(row);
  }
  for (const item of reviewable) {
    const row = document.createElement("article");
    row.className = "today-task legacy-review-task";
    row.append(
      text("span", "Internal archive review", "today-task-state"),
      text("strong", item.name || "Retained customer record"),
      text("span", `${item.stage} record · ${item.legacy_next_action || "Review the retained history"} · no customer contact`, "today-task-detail"),
    );
    const button = text("button", "Open record and source history");
    button.type = "button";
    button.addEventListener("click", () => {
      searchNode.value = "";
      renderLegacy();
      const card = document.getElementById(`legacy-record-${item.id}`);
      const history = card?.querySelector(".legacy-history");
      if (history) history.open = true;
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    row.append(button);
    todayListNode.append(row);
  }
}

function renderToday() {
  const now = new Date();
  const todayKey = melbourneDayKey(now);
  const finished = new Set(["closed", "closed_not_proceeding", "declined", "complete"]);
  const open = enquiries.filter(item => !finished.has(String(item.status || "").toLowerCase())
    && !finished.has(String(item.stage || "").toLowerCase()));
  const tasks = open.map(item => ({ ...item, due: crmStoredDate(item.next_action_at) }))
    .filter(item => !Number.isNaN(item.due.getTime()))
    .sort((a, b) => a.due - b.due);
  const overdue = tasks.filter(item => melbourneDayKey(item.due) < todayKey);
  const dueToday = tasks.filter(item => melbourneDayKey(item.due) === todayKey);
  const todayLabel = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  todayDateNode.textContent = `${todayLabel} · Melbourne time`;
  todayMetricsNode.replaceChildren();
  const archiveReviews = legacyRecords.filter(item =>
    ["assessment", "proposal"].includes(String(item.stage || "").trim().toLowerCase()) &&
    (String(item.contact_permission_status || "unknown").toLowerCase() !== "verified" || Number(item.do_not_contact) === 1),
  ).length;
  for (const [label, value] of [["Open enquiries", open.length], ["Overdue actions", overdue.length], ["Due today", dueToday.length], ["Archive reviews", archiveReviews]]) {
    const metric = document.createElement("div");
    metric.className = "today-metric";
    metric.append(text("strong", String(value)), text("span", label));
    todayMetricsNode.append(metric);
  }
  todayListNode.replaceChildren();
  const priority = [...overdue, ...dueToday];
  const visible = priority.length ? priority : tasks.slice(0, 3);
  if (!visible.length) {
    todayNextNode.textContent = archiveReviews
      ? `${archiveReviews} historical assessment or proposal records need internal review; customer contact remains blocked.`
      : "No saved follow-up actions are open.";
    todayListNode.append(text("p", archiveReviews ? "No active customer follow-ups are due. Historical records below are review-only." : "New enquiries and their next actions will appear here.", "crm-empty"));
    renderLegacyPermissionReview();
    return;
  }
  const first = visible[0];
  todayNextNode.textContent = `${priority.length ? "Next due action" : "Next scheduled action"}: ${first.name} — ${first.next_action || "Review enquiry"}`;
  for (const item of visible) {
    const row = document.createElement("article");
    row.className = "today-task";
    const dueDay = melbourneDayKey(item.due);
    const label = dueDay < todayKey ? "Overdue" : dueDay === todayKey ? "Today" : "Upcoming";
    const time = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(item.due);
    row.append(text("span", label, `today-task-state${label === "Overdue" ? " overdue" : ""}`), text("strong", item.name), text("span", `${item.next_action || "Review enquiry"} · ${time}`, "today-task-detail"));
    const reviewableDraft = (Array.isArray(item.activity) ? item.activity : [])
      .find(event => event.event_type === "assessment_follow_up_prepared"
        && event.assessment_follow_up_draft?.requires_owner_review === true
        && typeof event.assessment_follow_up_draft.note === "string");
    const edit = text("button", reviewableDraft ? "Review scheduled draft" : "Open and reschedule");
    edit.type = "button";
    edit.addEventListener("click", () => {
      if (reviewableDraft) {
        const card = document.getElementById(`crm-enquiry-${item.id}`);
        const timeline = card?.querySelector(".crm-timeline");
        const draftPanel = card?.querySelector(".crm-follow-up-draft");
        if (card && timeline && draftPanel) {
          card.scrollIntoView({ behavior: "smooth", block: "start" });
          timeline.open = true;
          draftPanel.open = true;
          draftPanel.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
      }
      const form = document.getElementById(`followup-${item.id}`);
      form?.scrollIntoView({ behavior: "smooth", block: "center" });
      form?.querySelector('[name="next_action"]')?.focus({ preventScroll: true });
    });
    row.append(edit);
    todayListNode.append(row);
  }
  renderLegacyPermissionReview();
}


const milestoneActions = [
  ["customer_acceptance_recorded","Record verified customer acceptance"],["class_a_project_confirmed","Record Class A project confirmation"],
  ["installer_handover_filed","Record manual Drive handover filed"],["installation_date_recorded","Record expected installation date"],
  ["installation_outcome_confirmed","Confirm actual installation outcome"],["final_payment_request_recorded","Record whether final payment was requested"],
  ["final_customer_payment_reconciled","Reconcile final customer payment evidence"],["commission_payment_reconciled","Record Mark commission status"],
  ["project_cancellation_recorded","Record verified project cancellation"],["project_dispute_recorded","Refer a project dispute"],
  ["project_variation_referred","Refer a proposed project variation"],["installer_issue_referred","Refer an installation or warranty issue"],
  ["project_exception_resolved","Record resolution evidence for an open issue"],["aftercare_owner_review_task_recorded","Record owner aftercare review"],
  ["long_term_care_follow_up_recorded","Authorize a relevant later care follow-up"],["customer_review_request_ready_recorded","Verify customer satisfaction and prepare an honest review invitation"],
  ["customer_handover_share_authorized_recorded","Record written customer permission to share selected files"],
  ["customer_handover_share_withdrawn_recorded","Record withdrawal of file-sharing permission"],
];
function addSelect(form,name,label,options){
  const wrapper=document.createElement("label");wrapper.append(document.createTextNode(label));
  const select=document.createElement("select");select.name=name;select.required=true;
  for(const pair of [["","Choose…"],...options])select.append(new Option(pair[1],pair[0]));
  wrapper.append(select);form.append(wrapper);return wrapper;
}
function addInput(form,name,label,type="text",placeholder=""){
  const wrapper=document.createElement("label");wrapper.append(document.createTextNode(label));
  const input=document.createElement("input");input.name=name;input.type=type;input.required=true;
  if(placeholder)input.placeholder=placeholder;if(type==="text")input.maxLength=200;
  wrapper.append(input);form.append(wrapper);return wrapper;
}
function renderProjectMilestones(card,item){
  const panel=document.createElement("details");panel.className="crm-project-milestones";
  panel.append(text("summary","Accepted project, installation and aftercare checkpoints"));
  panel.append(text("p","Record only facts checked in OpenSolar, Lark, Drive, Class A or bank evidence. Each entry is internal; this panel does not send customer messages, approve technical design, collect payment or confirm an unverified outcome.","crm-meta"));
  const status=text("p","Loading verified proposal versions and project history…","crm-status");status.setAttribute("role","status");status.setAttribute("aria-live","polite");panel.append(status);
  const history=document.createElement("ol");history.className="crm-project-history";panel.append(history);
  const form=document.createElement("form");form.className="crm-project-milestone-form";panel.append(form);card.append(panel);
  let lifecycle=[],milestones=[];
  const fieldset=document.createElement("fieldset"),legend=document.createElement("legend");legend.textContent="Record one owner-verified milestone";fieldset.append(legend);form.append(fieldset);
  const projectField=addSelect(fieldset,"project","Verified Sent proposal version",[]),projectSelect=projectField.querySelector("select");
  const actionField=addSelect(fieldset,"action","Milestone",milestoneActions),actionSelect=actionField.querySelector("select");
  const optionalFields=document.createElement("div");optionalFields.className="crm-project-milestone-fields";fieldset.append(optionalFields);
  addInput(fieldset,"evidence_reference","Provider evidence ID (OpenSolar:ID, ClassA:ID, Lark:ID, Drive:ID or Bank:ID)","text","Do not paste customer content");
  const confirmWrap=document.createElement("label"),confirm=document.createElement("input");confirm.type="checkbox";confirm.name="owner_confirmed";confirm.required=true;confirmWrap.append(confirm,document.createTextNode(" I checked this exact source and milestone."));fieldset.append(confirmWrap);
  const submit=document.createElement("button");submit.type="submit";submit.textContent="Record verified milestone";submit.disabled=true;form.append(submit);
  function selectedProject(){const parts=projectSelect.value.split("\u001f");return lifecycle.find(x=>x.action==="sent_confirmed"&&x.opensolar_project_id===parts[0]&&x.proposal_version===parts[1]);}
  function visibleHistory(){
    history.replaceChildren();const p=selectedProject();
    const entries=p?milestones.filter(x=>x.opensolar_project_id===p.opensolar_project_id&&x.proposal_version===p.proposal_version):[];
    for(const event of entries){const li=document.createElement("li");li.append(text("strong",event.title||event.action),text("span",String(event.recorded_at||"")+(event.event_date?" · Event date "+event.event_date:"")+(event.evidence_reference?" · Source "+event.evidence_reference:""),"crm-meta"));history.append(li);}
    if(!entries.length)history.append(text("li","No project milestones are recorded for this proposal version.","crm-meta"));
  }
  function showFields(){
    optionalFields.replaceChildren();const action=actionSelect.value,project=selectedProject();if(!project)return;
    const fields=[];
    if(action==="customer_acceptance_recorded"){fields.push(["acceptance_method","Acceptance route",[["opensolar_online","OpenSolar online acceptance"],["offline_signed","Offline signed agreement"],["class_a_confirmation","Class A confirmation"]]]);fields.push(["accepted_option","Customer’s accepted option"]);fields.push(["event_date","Verified acceptance date",null,"date"]);}
    if(action==="installer_handover_filed")fields.push(["drive_folder_url","Private customer Drive folder URL",null,"url"]);
    if(action==="installation_date_recorded")fields.push(["event_date","Expected installation date",null,"date"]);
    if(action==="installation_outcome_confirmed"){fields.push(["outcome","Verified outcome",[["completed","Completed"],["completed_with_issues","Completed with issues"],["rescheduled","Rescheduled"],["not_installed","Not installed"],["uncertain","Uncertain"]]]);fields.push(["event_date","Verified installation or rescheduled date",null,"date"]);fields.push(["payment_request_status","Class A final payment request through OpenSolar",[["issued","Issued"],["not_issued","Not issued"],["unsure","Unsure"],["not_applicable","Not applicable"]]]);}
    if(action==="final_payment_request_recorded")fields.push(["payment_request_status","Class A final payment request through OpenSolar",[["issued","Issued"],["not_issued","Not issued"],["unsure","Unsure"],["not_applicable","Not applicable"]]]);
    if(action==="commission_payment_reconciled"){fields.push(["commission_eligibility","Commission eligibility",[["eligible","Verified eligible"],["not_eligible","Verified not eligible"],["unconfirmed","Unconfirmed"]]]);fields.push(["commission_status","Commission status",[["expected","Expected"],["invoice_issued","Invoice issued"],["received","Actually received"],["not_yet_due","Not yet due"],["not_applicable","Not applicable"],["unknown","Unknown"]]]);fields.push(["commission_amount_aud","Amount received in AUD (required when received)"]);fields.push(["event_date","Date received (required when received)",null,"date"]);}
    if(action==="project_exception_resolved"){const open=milestones.filter(e=>e.opensolar_project_id===project.opensolar_project_id&&e.proposal_version===project.proposal_version&&["project_cancellation_recorded","project_dispute_recorded","project_variation_referred","installer_issue_referred"].includes(e.action)&&!milestones.some(r=>r.action==="project_exception_resolved"&&r.resolves_event_id===e.id));fields.push(["resolves_event_id","Open issue to resolve",open.map(e=>[e.id,(e.title||e.action)+" · "+(e.recorded_at||"")])]);}
    if(action==="long_term_care_follow_up_recorded"){fields.push(["care_horizon","When",[["180_days","About six months"],["365_days","About twelve months"]]]);fields.push(["care_reason","Customer need",[["system_use","System use"],["bill_review","Bill review"],["warranty_reminder","Warranty reminder"],["changed_load","Changed energy use"],["ev_battery_interest","EV or battery interest"],["property_expansion","Property expansion"]]]);}
    if(action==="customer_review_request_ready_recorded"){fields.push(["event_date","Date of the customer's positive satisfaction message",null,"date"]);fields.push(["review_destination_url","Verified public review destination URL",null,"url"]);}
    if(action==="customer_handover_share_authorized_recorded"||action==="customer_handover_share_withdrawn_recorded")fields.push(["event_date","Date of written customer permission or withdrawal",null,"date"]);
    for(const field of fields){const name=field[0],label=field[1],options=field[2],type=field[3];if(options)addSelect(optionalFields,name,label,options);else addInput(optionalFields,name,label,type||"text");}
    if(action==="installation_outcome_confirmed"){const outcome=optionalFields.querySelector("[name=outcome]"),eventDate=optionalFields.querySelector("[name=event_date]");const updateDateRequirement=()=>{eventDate.required=["completed","completed_with_issues","rescheduled"].includes(outcome.value);};outcome.addEventListener("change",updateDateRequirement);updateDateRequirement();}
    visibleHistory();
  }
  actionSelect.addEventListener("change",showFields);projectSelect.addEventListener("change",()=>{showFields();});
  async function load(){
    try{
      const responses=await Promise.all([fetch("/api/crm/proposal-lifecycle?enquiry="+encodeURIComponent(item.id),{credentials:"same-origin",cache:"no-store"}),fetch("/api/crm/project-milestones?enquiry_id="+encodeURIComponent(item.id),{credentials:"same-origin",cache:"no-store"})]);
      const bodies=await Promise.all(responses.map(r=>r.json()));
      if(!responses[0].ok||!responses[1].ok)throw new Error(bodies[0].error||bodies[1].error||"Project history unavailable.");
      lifecycle=Array.isArray(bodies[0].lifecycle)?bodies[0].lifecycle:[];milestones=Array.isArray(bodies[1].milestones)?bodies[1].milestones:[];
      const sent=lifecycle.filter(x=>x.action==="sent_confirmed"&&x.opensolar_project_id&&x.proposal_version);
      projectSelect.replaceChildren(new Option(sent.length?"Choose a verified Sent proposal":"No verified Sent proposal available",""));
      for(const p of sent)projectSelect.append(new Option(p.opensolar_project_id+" · "+p.proposal_version,p.opensolar_project_id+"\u001f"+p.proposal_version));
      submit.disabled=!sent.length;status.textContent=sent.length?sent.length+" verified Sent proposal version"+(sent.length===1?"":"s")+" available. Milestone records stay internal.":"A proposal must first be confirmed in the authorized Lark Sent folder.";visibleHistory();
    }catch(error){status.textContent=error instanceof Error?error.message:"Project history unavailable.";status.classList.add("error");}
  }
  form.addEventListener("submit",async event=>{
    event.preventDefault();const project=selectedProject();if(!project||!actionSelect.value)return;
    submit.disabled=true;status.textContent="Saving the owner-verified milestone…";status.classList.remove("error");
    const body={enquiry_id:item.id,action:actionSelect.value,opensolar_project_id:project.opensolar_project_id,proposal_version:project.proposal_version,owner_confirmed:confirm.checked};
    for(const input of form.querySelectorAll("[name]")){if(["project","action","owner_confirmed"].includes(input.name))continue;if(input.type==="checkbox")body[input.name]=input.checked;else if(input.value.trim())body[input.name]=input.value.trim();}
    try{
      const response=await fetch("/api/crm/project-milestones",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)}),result=await response.json();      if(!response.ok)throw new Error(result.error||"Milestone was not recorded.");
      milestones=Array.isArray(result.milestones)?result.milestones:milestones;status.textContent="Saved in the customer timeline. No customer message was sent.";visibleHistory();form.reset();projectSelect.value=project.opensolar_project_id+"\u001f"+project.proposal_version;submit.disabled=false;showFields();updateHandoverAvailability();
    }catch(error){status.textContent=error instanceof Error?error.message:"Milestone was not recorded.";status.classList.add("error");submit.disabled=false;}
  });
  load();
}

function text(tag, value, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value ?? "";
  return element;
}

function billReviewCandidateText(field, candidate) {
  const label = String(field ?? "field").replaceAll("_", " ");
  const status = candidate?.status === "conflicting_candidates"
    ? "conflicting readings; compare with the original before using either"
    : "unverified candidate";
  return `${label}: ${String(candidate?.candidate ?? "")} — ${status} — source: ${String(candidate?.evidence ?? "")}`;
}

function billReviewGapText(gap) {
  const label = String(gap?.field ?? "evidence").replaceAll("_", " ");
  const why = String(gap?.why_it_matters ?? "This information may affect the estimate.");
  const ownerAction = String(gap?.owner_action ?? "Review the original bill.");
  const question = typeof gap?.customer_question_draft === "string" && gap.customer_question_draft.trim()
    ? ` Possible customer question after checking the original: ${gap.customer_question_draft}`
    : "";
  return `${label}: ${why} Owner check: ${ownerAction}${question}`;
}

function localInputValue(value) {
  if (!value) return "";
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// A private, owner-entered report workbench. No CRM writes or customer sends.
// Section 3.6–3.9: link exactly owner-checked fields to the stored bill hash.
// Extracted candidates may prefill fields, but never become verified automatically.
// Customer permission for ChatGPT evidence drafting is separate from marketing
// or ordinary email service permission. No inference from providing a bill.
function appendAssessmentPermissionControl(card,item) {
  const hasPermission=item.assessment_ai_handoff_consent?.allowed===true;
  const stopped=new Set(["closed","closed_not_proceeding","declined","complete"]);
  const eligible=!stopped.has(String(item.status||"").trim().toLowerCase()) &&
    !stopped.has(String(item.stage||"").trim().toLowerCase()) &&
    Boolean(item.status&&item.stage) && Number(item.identity_review_required)!==1 &&
    Number(item.do_not_contact)!==1;
  const panel=document.createElement("details");
  panel.className="crm-assessment-permission";
  panel.append(text("summary",hasPermission
    ?"AI-assessment privacy preferences (optional)"
    :"AI-assessment privacy preferences (optional)"));
  panel.append(text("p",hasPermission
    ?"This is an optional preference record. Ordinary assessments use general, de-identified energy figures; no separate AI permission step is required. Record an express customer objection here if received."
    :"The ordinary de-identified assessment can proceed without a second checkbox. If the customer expressly objects to AI-assisted drafting, record that objection here.",
    "crm-meta"));
  if(!eligible && !hasPermission) {
    panel.append(text("p","This enquiry cannot use an external drafting handoff until its case restrictions are resolved. You may still record a refusal.","crm-file-safety"));
  }
  const form=document.createElement("form");
  form.className="crm-assessment-permission-fields";
  const choose=document.createElement("select");
  const label=document.createElement("label");
  label.textContent="Customer's direct decision";
  for(const [value,caption] of [
    ["","Choose the decision the customer actually gave"],
    ["allowed","Customer explicitly agrees after a previous refusal"],
    ["withdrawn","Customer expressly refuses or withdraws AI-assisted drafting"]
  ]) {
    const opt=new Option(caption,value);
    if(value==="allowed"&&!eligible)opt.disabled=true;
    choose.add(opt);
  }
  choose.required=true;label.append(choose);form.append(label);
  const evidenceLabel=document.createElement("label");evidenceLabel.textContent="How was permission given?";
  const source=document.createElement("select");source.required=true;
  for(const [value,caption] of [
    ["","Choose the actual source"],
    ["phone_conversation","Direct conversation by telephone"],
    ["email_reply","Explicit agreement in a received email"],
    ["in_person","Direct conversation in person"],
    ["other_direct","Other explicit direct conversation"],
    ["customer_withdrew","Customer declined or withdrew"]
  ])source.add(new Option(caption,value));
  evidenceLabel.append(source);form.append(evidenceLabel);
  choose.addEventListener("change",()=>{
    const withdrawing=choose.value==="withdrawn";
    source.value=withdrawing?"customer_withdrew":"";
    for(const option of source.options){
      option.disabled=option.value==="customer_withdrew"?!withdrawing:withdrawing&&option.value!=="";
    }
  });
  const noteLabel=document.createElement("label");noteLabel.textContent="What did the customer confirm? (brief audit note, no account numbers)";
  const note=document.createElement("textarea");
  note.rows=2;note.maxLength=500;note.minLength=18;note.required=true;
  note.placeholder="E.g. During the assessment call, customer expressly agreed to minimised information being used by ChatGPT for an internal draft.";
  noteLabel.append(note);form.append(noteLabel);
  const attestLabel=document.createElement("label");attestLabel.className="crm-assessment-permission-attest";
  const attest=document.createElement("input");attest.type="checkbox";attest.required=true;
  attestLabel.append(attest,document.createTextNode(" I am recording the customer's actual decision, not assuming permission from a bill or appointment."));
  form.append(attestLabel);
  const button=document.createElement("button");button.type="submit";
  button.textContent="Record customer's decision";
  const status=text("p","","crm-meta");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  form.append(button,status);
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(!form.reportValidity())return;
    if(choose.value==="allowed"&&!eligible){status.textContent="New permission cannot be granted for this record.";return;}
    button.disabled=true;status.textContent="Saving the customer's directly confirmed decision…";
    try{
      const response=await fetch("/api/crm/assessment-permission",{
        method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
        body:JSON.stringify({enquiry_id:item.id,allowed:choose.value==="allowed",
          source:source.value,evidence_note:note.value.trim(),confirmed:attest.checked})
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Permission could not be saved.");
      status.classList.remove("error");
      status.textContent=result.allowed
        ?"Customer direction recorded. A de-identified assessment is available if other case restrictions allow it."
        :"Customer refusal recorded. Further AI-assisted assessment handoffs are blocked.";
      await load();
    }catch(error){
      status.classList.add("error");
      status.textContent=error instanceof Error?error.message:"Permission could not be recorded.";
    }finally{button.disabled=false;}
  });
  panel.append(form);card.append(panel);
}

// Workflow 3.10-3.12: show the owner practical decisions, not raw JSON.
function displayOwnerAssessmentSummary(target, summary) {
  target.replaceChildren();
  if (!summary?.ok) {
    target.append(text("p", summary?.reason || "This report summary could not be displayed.", "crm-file-safety"));
    return;
  }
  const intro=text("p",summary.disclaimer,"crm-meta");
  target.append(intro);
  if(summary.warnings.length){
    const warning=document.createElement("section");warning.className="crm-assessment-review-warning";
    warning.append(text("h4","Important checks before approval"));
    for(const message of summary.warnings)warning.append(text("p",message,"crm-file-safety"));
    target.append(warning);
  }
  const addItems=(title,items)=>{
    target.append(text("h4",title));
    const dl=document.createElement("dl");dl.className="crm-assessment-review-grid";
    for(const item of items){
      const row=document.createElement("div");row.className="crm-assessment-review-fact";
      row.append(text("dt",item.label),text("dd",item.value));
      dl.append(row);
    }
    target.append(dl);
  };
  addItems("The three answers to check in the actual PDF",summary.primary);
  // Keep the key three answers and material warnings in view. Supporting
  // assumptions and audit evidence stay available without overwhelming the
  // single owner decision. Nothing here independently verifies the PDF.
  const extra=document.createElement("details");
  extra.className="crm-assessment-more-evidence";
  extra.append(text("summary","See options, assumptions and supporting figures"));
  const mainTarget=target;
  target=extra;
  addItems("Evidence, outcomes and uncertainties",summary.additional);
  target.append(text("h4","Compared options"));
  for(const option of summary.scenarios) {
    const box=document.createElement("section");box.className="crm-assessment-review-option";
    box.append(text("strong",option.label),text("p",option.outcome,"crm-meta"));
    target.append(box);
  }
  target.append(text("h4","What is needed before a formal proposal"));
  if(!summary.requests.length)target.append(text("p","No separate customer evidence requests are recorded.","crm-meta"));
  for(const request of summary.requests){
    const box=document.createElement("section");box.className="crm-assessment-review-option";
    box.append(text("strong",request.title),text("p",request.reason,"crm-meta"));
    if(request.method)box.append(text("p","Suggested safe collection: "+request.method.replaceAll("_"," "), "crm-meta"));
    target.append(box);
  }
  if(summary.installerChecks.length){
    target.append(text("h4","Qualified installer checks"));
    for(const check of summary.installerChecks)target.append(text("p",check,"crm-meta"));
  }
  if(summary.assumptions.length){
    target.append(text("h4","Recorded assumptions"));
    for(const assumption of summary.assumptions)target.append(text("p",assumption,"crm-meta"));
  }
  if(summary.customerNote)target.append(text("p","Suggested customer explanation: "+summary.customerNote,"crm-meta"));
  mainTarget.append(extra);
}

function appendOwnerBillFactReview(row, item, file) {
  if (["closed","closed_not_proceeding","declined","complete"].includes(String(item.status||"").toLowerCase()) ||
      ["closed","closed_not_proceeding","declined","complete"].includes(String(item.stage||"").toLowerCase())) return null;
  const labels = {
    retailer:"Retailer",bill_period:"Billing period (as shown)",billed_days:"Days billed",
    total_usage_kwh:"Usage (kWh)",total_amount_due:"Bill total (e.g. $300.00)",
    supply_charge:"Daily supply rate (e.g. $1.10/day)",
    usage_rate:"General usage rate (e.g. 32c/kWh)",
    peak_usage_rate:"Peak rate (with units)",offpeak_usage_rate:"Off-peak rate (with units)",
    controlled_load_rate:"Controlled-load rate (with units)",
    solar_export_kwh:"Solar export (kWh)",solar_generation_kwh:"Solar generation (kWh)",
    feed_in_tariff:"Feed-in rate (with units)",demand_charge:"Demand charge (with units)",
    taxes:"GST or taxes (e.g. $30.00)"
  };
  const details=document.createElement("details");
  details.className="crm-bill-review-confirm";
  details.append(text("summary","Record bill facts checked against this file"));
  details.append(text("p","First open the original file. Check the important values against the bill, not just extracted text. Leave unknown fields blank; only the checked values will appear in an authorised ChatGPT assessment handoff.","crm-meta"));
  const form=document.createElement("form");
  form.className="crm-bill-reviewed-fields";
  const fields={};
  for(const [key,label] of Object.entries(labels)){
    const wrap=document.createElement("label");
    wrap.textContent=label;
    const input=document.createElement("input");
    input.type="text";input.name=key;input.maxLength=120;
    input.placeholder=key.endsWith("_kwh")?"Number only":"Copy the value and units exactly";
    wrap.append(input);form.append(wrap);fields[key]=input;
  }
  const noteWrap=document.createElement("label");
  noteWrap.textContent="What pages did you personally compare? (required)";
  const note=document.createElement("textarea");
  note.rows=2;note.minLength=12;note.maxLength=500;note.required=true;
  note.placeholder="For example: Compared the bill summary and tariff page with the original PDF.";
  noteWrap.append(note);form.append(noteWrap);
  const confirmLabel=document.createElement("label");
  confirmLabel.className="crm-bill-confirm-check";
  const confirm=document.createElement("input");
  confirm.type="checkbox";confirm.required=true;
  confirmLabel.append(confirm,document.createTextNode(" I checked these entries against the original bill. They are not automatically verified by AI."));
  form.append(confirmLabel);
  const button=document.createElement("button");
  button.type="submit";button.textContent="Save checked bill facts to assessment brief";
  const status=text("p","","crm-meta");status.setAttribute("role","status");
  status.setAttribute("aria-live","polite");form.append(button,status);
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(!form.reportValidity())return;
    const facts={};
    for(const [key,input] of Object.entries(fields)){if(input.value.trim())facts[key]=input.value.trim();}
    if(!Object.keys(facts).length){status.textContent="Enter at least one value checked on the original bill.";return;}
    button.disabled=true;status.textContent="Saving the checked values against this source…";
    try{
      const response=await fetch("/api/crm/bill-review-verify",{
        method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
        body:JSON.stringify({enquiry_id:item.id,document_id:file.id,confirmed:confirm.checked,
          review_note:note.value.trim(),facts})
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"This source review could not be saved.");
      status.textContent="Saved "+result.verified_fields+" checked value(s). Future consented ChatGPT handoffs can use these source-linked facts. No email or report was sent.";
      status.classList.remove("error");
      confirm.checked=false;
    }catch(error){
      status.classList.add("error");status.textContent=error instanceof Error?error.message:"Could not save source review.";
    }finally{button.disabled=false;}
  });
  details.append(form);row.append(details);
  return (review) => {
    const candidates=review?.fields||{};
    const prefill=document.createElement("button");
    prefill.type="button";prefill.textContent="Prefill from extracted candidates (check before saving)";
    prefill.addEventListener("click",()=>{
      let count=0;
      for(const [key,input] of Object.entries(fields)){
        const entries=Array.isArray(candidates[key])?candidates[key]:[];
        if(entries.length===1 && entries[0]?.status!=="conflicting_candidates" &&
            typeof entries[0]?.candidate==="string" && !input.value.trim()){
          input.value=entries[0].candidate.trim().slice(0,120);count++;
        }
      }
      details.open=true;
      status.textContent=count
        ? "Prefilled "+count+" unverified candidate(s). Compare every field and its units with the original bill before confirming."
        : "No unambiguous candidate values were available. Enter only facts you can personally check.";
    });
    return prefill;
  };
}

function appendOwnerAssessmentDraft(card, item) {
  const stopped = ["closed", "closed_not_proceeding", "declined", "complete"];
  if (stopped.includes(String(item.status || "").toLowerCase()) ||
      stopped.includes(String(item.stage || "").toLowerCase())) return;
  const panel = document.createElement("details");
  panel.className = "crm-assessment-workbench";
  panel.append(text("summary", "Optional internal worksheet — not the approved ChatGPT assessment"));
  panel.append(text("p",
    "Optional manual fallback only (not workflow 3.9). Use the consented ChatGPT assessment handoff above for the finished customer PDF. This worksheet is not saved to the CRM, does not replace the full assessment, and sends nothing.",
    "crm-meta"));
  const fileCount = Array.isArray(item.bill_documents) ? item.bill_documents.length : 0;
  panel.append(text("p", fileCount
    ? "Bill documents attached: " + fileCount + ". Read and check the original bill before entering figures."
    : "No bill is attached to this enquiry. Any report will clearly say that the figures are preliminary or unverified.",
    fileCount ? "crm-meta" : "crm-file-safety"));
  const form = document.createElement("form");
  form.className = "crm-assessment-draft-fields";
  const createNumber = (label,name,hint,required=true,defaultValue="") => {
    const wrap=document.createElement("label");
    wrap.append(document.createTextNode(label));
    const input=document.createElement("input");
    input.type="number"; input.name=name; input.step="any"; input.min="0";
    input.placeholder=hint; input.required=required; input.value=defaultValue;
    wrap.append(input);form.append(wrap);
    return input;
  };
  const createTextArea = (label,name,placeholder,min=20) => {
    const wrap=document.createElement("label");
    wrap.append(document.createTextNode(label));
    const area=document.createElement("textarea");
    area.name=name; area.rows=3; area.required=true;
    area.minLength=min; area.maxLength=1800; area.placeholder=placeholder;
    wrap.append(area);form.append(wrap);
    return area;
  };
  const evidenceLabel=document.createElement("label");
  evidenceLabel.append(document.createTextNode("What have you checked?"));
  const evidence=document.createElement("select");
  evidence.name="evidence";
  for(const [value,label] of [
    ["preliminary","Preliminary information — bill not verified"],
    ["bill_reviewed","I have reviewed the electricity bill"],
  ]) evidence.append(new Option(label,value));
  evidenceLabel.append(evidence);form.append(evidenceLabel);
  createNumber("Current annual electricity cost ($)","annual_bill_aud","e.g. 3000");
  createNumber("Current annual grid usage (kWh, optional)","annual_usage_kwh","e.g. 7500",false);
  createNumber("Solar size to investigate (kW)","solar_kw","e.g. 6.6");
  createNumber("Usable battery capacity (kWh, 0 for solar only)","battery_kwh","e.g. 0",true,"0");
  createNumber("Lowest estimated annual savings ($)","savings_low_aud","e.g. 1500");
  createNumber("Highest estimated annual savings ($)","savings_high_aud","e.g. 2000");
  createNumber("Lowest indicative installed price ($)","cost_low_aud","e.g. 10000");
  createNumber("Highest indicative installed price ($)","cost_high_aud","e.g. 14000");
  createTextArea("Where do these figures come from?","evidence_note",
    "Bill period, checked charges, supplier quote or reason for the savings range.",12);
  createTextArea("Important assumptions or information still missing","assumptions",
    "Tariff changes, usage timing, roof or electrical checks, exports, equipment suitability.");
  createTextArea("Your qualified initial recommendation","recommendation",
    "What option is worth investigating and what needs installer confirmation?");
  const agreement=document.createElement("label");
  agreement.className="crm-assessment-confirm";
  const check=document.createElement("input");check.type="checkbox";check.name="owner_checked";check.required=true;
  agreement.append(check,document.createTextNode(" I have checked the entered figures and understand this creates an INTERNAL DRAFT, not an approved report or customer email."));
  form.append(agreement);
  const button=document.createElement("button");button.type="submit";
  button.textContent="Prepare three-page assessment draft";
  const status=text("p","","crm-meta");
  status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  form.append(button,status);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!form.reportValidity()) return;
    const values={};
    for(const [name,value] of new FormData(form).entries()) values[name]=String(value);
    values.owner_checked=check.checked;
    // Open on the original click before import: browsers otherwise block the tab.
    const draftTab=window.open("","_blank");
    if(draftTab) draftTab.document.body.textContent="Preparing private draft. No customer message is being sent.";
    button.disabled=true;status.textContent="Checking the numbers and preparing the printable draft…";
    try {
      const module=await import("/crm/assessment-draft.mjs");
      const outcome=module.openOwnerDraft(item,values,()=>draftTab);
      if(!outcome.ok){
        if(draftTab&&!draftTab.closed)draftTab.close();
        status.textContent=outcome.errors.join(" ");
        status.classList.add("error");
      }else{
        status.classList.remove("error");
        status.textContent="Private draft opened in a new tab. Review all pages, then choose Print / Save as PDF. Nothing was saved or sent by the CRM.";
      }
    }catch(error) {
      if(draftTab&&!draftTab.closed)draftTab.close();
      status.textContent="The draft could not be created. Review the figures and try again. No report was saved or sent.";
      status.classList.add("error");
    }finally{button.disabled=false;}
  });
  panel.append(form);
  card.append(panel);
}

function render() {
  const query = searchNode.value.trim().toLocaleLowerCase("en-AU");
  const filtered = enquiries.filter(item => [item.name, item.email, item.reference, item.interest, item.postcode, item.property_name, item.property_address, item.property_suburb, item.message, ...(Array.isArray(item.properties) ? item.properties.flatMap(site => [site.property_name, site.property_address, site.property_suburb, site.postcode]) : [])]
    .some(value => String(value ?? "").toLocaleLowerCase("en-AU").includes(query)));
  listNode.replaceChildren();
  if (!filtered.length) {
    listNode.append(text("p", query ? "No enquiries match that search." : "No enquiries have been received yet.", "crm-empty"));
    return;
  }

  for (const item of filtered) {
    const card = document.createElement("article");
    card.id = `crm-enquiry-${item.id}`;
    card.className = "crm-card";
    const head = document.createElement("div");
    head.className = "crm-card-head";
    const identity = document.createElement("div");
    identity.append(text("h2", item.name), text("div", `${item.reference} · ${item.interest}`, "crm-ref"));
    const date = new Date(item.created_at.includes("T") ? item.created_at : `${item.created_at.replace(" ", "T")}Z`);
    head.append(identity, text("span", Number.isNaN(date.getTime()) ? item.created_at : date.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }), "crm-date"));
    card.append(head);

    if (!["closed", "closed_not_proceeding", "declined", "complete"].includes(String(item.status || "").toLowerCase())) {
      const casePack = document.createElement("details");
      casePack.className = "crm-case-pack";
      casePack.append(text("summary", "Prepare OpenSolar case pack — owner-started only"));
      casePack.append(text("p", "Downloads an owner-only, source-labelled preparation file for a signed-in Work/OpenSolar handoff. It contains no bill-file contents, creates no OpenSolar project, sends no customer message, and does not approve technical design or pricing.", "crm-meta"));
      const casePackLink = document.createElement("a");
      casePackLink.href = `/api/crm/proposal-package?enquiry=${encodeURIComponent(item.id)}`;
      casePackLink.textContent = "Download OpenSolar preparation pack (JSON)";
      casePackLink.download = `ewm-opensolar-${String(item.reference || "case").replace(/[^A-Za-z0-9_-]/g, "_")}.json`;
      casePack.append(casePackLink);
      card.append(casePack);
    }

    const details = document.createElement("p");
    details.className = "crm-meta";
    const channelLabels = { email: "Email", phone: "Phone call", sms: "Text message" };
    const marketingLabel = Number(item.marketing_consent) === 1 ? "Opted in to updates" : "No marketing permission";
    details.textContent = [item.email, item.phone, item.postcode ? `Postcode ${item.postcode}` : null, `Preferred: ${channelLabels[item.contact_preference] || "Email"}`, marketingLabel].filter(Boolean).join(" · ");
    card.append(details);

    const propertyTypes = { home: "House", apartment: "Apartment or unit", business: "Business", farm: "Farm", club: "Club or community", multi_site: "Multiple sites", other: "Other" };
    const sites = Array.isArray(item.properties) ? item.properties : [];
    if (sites.length > 1) {
      card.append(text("p", `Sites supplied (${sites.length})`, "crm-meta"));
      const siteList = document.createElement("ul");
      siteList.className = "crm-site-list";
      for (const site of sites) {
        const label = [propertyTypes[site.property_type] || site.property_type, site.property_name, site.property_address, site.property_suburb, site.property_state, site.postcode,
          site.match_status ? `Owner verification: ${site.match_status.replaceAll("_", " ")}` : null,
          item.identity_review_required ? "Pending identity review" : null].filter(Boolean).join(" · ");
        siteList.append(text("li", label));
      }
      card.append(siteList);
    } else {
      const propertyDetails = [propertyTypes[item.property_type] || item.property_type, item.property_name, item.property_address, item.property_suburb, item.property_state, item.property_postcode || item.postcode].filter(Boolean);
      if (propertyDetails.length) card.append(text("p", `Property supplied: ${propertyDetails.join(" · ")}${item.property_match_status ? " · Owner verification: " + item.property_match_status.replaceAll("_", " ") : ""}`, "crm-meta"));
    }

    const linkedProperties = Array.isArray(item.linked_properties) ? item.linked_properties : [];
    if (linkedProperties.length) {
      card.append(text("p", `CRM-linked properties (${linkedProperties.length}${linkedProperties.length === 50 ? "+" : ""})`, "crm-meta"));
      const linkedList = document.createElement("ul");
      linkedList.className = "crm-site-list";
      for (const property of linkedProperties) {
        const label = [propertyTypes[property.property_type] || property.property_type, property.property_name,
          property.address_line, property.suburb, property.state, property.postcode,
          `CRM match: ${String(property.match_status || "unverified").replaceAll("_", " ")}`].filter(Boolean).join(" · ");
        linkedList.append(text("li", label));
      }
      card.append(linkedList);
    }

    const flags = document.createElement("div");
    flags.className = "crm-flags";
    flags.append(text("span", `Status: ${item.status}`, "crm-flag"));
    flags.append(text("span", `Customer update: ${progressLabels[item.customer_progress] || "Bill still needed"}`, "crm-flag"));
    if (Number(item.do_not_contact) === 1) flags.append(text("span", "Do not contact flag — review before any reply", "crm-flag warn"));
    if (Number(item.identity_review_required) === 1) flags.append(text("span", "Identity needs owner review", "crm-flag warn"));
    card.append(flags);

    if (item.message) card.append(text("p", item.message, "crm-message"));

    const calculatorContext = item.calculator_snapshot;
    if (calculatorContext?.inputs && typeof calculatorContext.inputs === "object") {
      const context = document.createElement("details");
      context.className = "crm-calculator-context";
      context.append(text("summary", "Detailed calculator answers — customer supplied, not verified against the bill"));
      const labels = {
        property_type: "Property type", postcode: "Postcode", bill_total: "Bill total (AUD)", bill_days: "Bill days",
        kwh_period: "Billed usage (kWh)", tariff_type: "Tariff type", daily_supply_charge: "Daily supply charge (AUD)",
        flat_rate: "Flat rate (AUD/kWh)", peak_rate: "Peak rate (AUD/kWh)", offpeak_rate: "Off-peak rate (AUD/kWh)",
        controlled_rate: "Controlled-load rate (AUD/kWh)", peak_usage_share_percent: "Peak usage share (%)",
        controlled_usage_share_percent: "Controlled-load share (%)", demand_charge_aud_per_kw: "Demand charge (AUD/kW)",
        demand_period: "Demand billing period", peak_demand_kw: "Billed peak demand (kW)", fit_rate: "Feed-in tariff (AUD/kWh)",
        usage_timing: "Usage timing", existing_solar: "Existing solar", existing_pv_size_kw: "Existing PV capacity (kW)",
        existing_pv_generation_kwh: "Annual PV generation (kWh)", existing_pv_export_kwh: "Annual solar exports (kWh)",
        battery_status: "Existing battery", battery_interest: "Battery interest", battery_usable_kwh: "Usable battery capacity (kWh)",
        battery_quote_aud: "Entered battery quote (AUD)", future_loads: "Future loads",
        monthly_usage_kwh: "Monthly grid imports", monthly_import_rate_aud_per_kwh: "Monthly effective import rates",
      };
      const list = document.createElement("dl");
      const profileMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      for (const [key, label] of Object.entries(labels)) {
        const value = calculatorContext.inputs[key];
        if (value === null || value === undefined || value === "") continue;
        let displayValue = String(value);
        if (Array.isArray(value) && value.length === 12 && key === "monthly_usage_kwh") {
          displayValue = value.map((amount, index) => `${profileMonths[index]}: ${Number(amount).toLocaleString("en-AU")} kWh`).join("; ");
        } else if (Array.isArray(value) && value.length === 12 && key === "monthly_import_rate_aud_per_kwh") {
          displayValue = value.map((rate, index) => `${profileMonths[index]}: ${Number(rate).toLocaleString("en-AU", { maximumFractionDigits: 3 })} AUD/kWh`).join("; ");
        }
        list.append(text("dt", label), text("dd", displayValue));
      }
      context.append(list);
      const estimate = calculatorContext.estimate;
      if (estimate) {
        context.append(text("p", "Online estimate only — not a bill-verified personal assessment, approved design or proposal.", "crm-file-safety"));
        if (Number.isFinite(estimate.annual_bill_aud)) context.append(text("p", `Estimated annual bill baseline: $${Number(estimate.annual_bill_aud).toLocaleString("en-AU")}.`, "crm-meta"));
        for (const scenario of estimate.scenarios || []) {
          const parts = [scenario.name];
          if (Number.isFinite(scenario.size_kw)) parts.push(`${scenario.size_kw} kW`);
          if (Array.isArray(scenario.annual_savings_range_aud)) parts.push(`estimated savings $${scenario.annual_savings_range_aud.map(value => Number(value).toLocaleString("en-AU")).join("–")}/year`);
          if (Array.isArray(scenario.installed_cost_range_aud)) parts.push(`indicative cost $${scenario.installed_cost_range_aud.map(value => Number(value).toLocaleString("en-AU")).join("–")}`);
          context.append(text("p", parts.join(" · "), "crm-meta"));
        }
      }
      card.append(context);
    }

    if (Array.isArray(item.activity) && item.activity.length) {
      const timeline = document.createElement("details");
      timeline.className = "crm-timeline";
      timeline.append(text("summary", `Customer timeline (${item.activity.length}${item.activity.length === 25 ? "+" : ""} events)`));
      for (const event of item.activity) {
        const occurred = new Date(String(event.occurred_at || ""));
        const when = Number.isNaN(occurred.getTime()) ? String(event.occurred_at || "") : occurred.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
        const summary = String(event.summary || "Recorded CRM activity");
        timeline.append(text("p", `${when ? `${when} · ` : ""}${summary}`, "crm-meta"));
        if (typeof event.owner_note === "string" && event.owner_note) timeline.append(text("p", event.owner_note, "crm-note-entry"));
        if (event.owner_decision && typeof event.owner_decision === "object") {
          const decisionLabels = {
            customer_goal: "Customer goal", preferred_option: "Preferred system option", cost_expectations: "Cost expectations",
            funding_preference: "Funding preference", decision_makers: "Decision-makers", target_timing: "Target timing",
            backup_future_loads: "Backup and future loads", constraints: "Constraints", concerns: "Concerns",
            missing_documents: "Missing evidence", chosen_next_step: "Customer-stated next step",
            preferred_contact_timing: "Preferred contact timing", customer_evidence: "Customer words or evidence",
          };
          for (const [key, label] of Object.entries(decisionLabels)) {
            const value = event.owner_decision[key];
            if (typeof value === "string" && value) timeline.append(text("p", label + ": " + value, "crm-note-entry"));
          }
        }
        const followUpDraft = event.assessment_follow_up_draft;
        if (followUpDraft && followUpDraft.requires_owner_review === true && typeof followUpDraft.note === "string") {
          const draftDetails = document.createElement("details");
          draftDetails.className = "crm-follow-up-draft";
          draftDetails.append(text("summary", "Scheduled follow-up draft — owner review only; not sent"));
          draftDetails.append(text("p", "Subject: " + followUpDraft.subject, "crm-meta"));
          draftDetails.append(text("p", followUpDraft.note, "crm-note-entry"));
          timeline.append(draftDetails);
        }
      }
      card.append(timeline);
    }

    const briefLink = document.createElement("a");
    briefLink.className = "crm-brief-link";
    briefLink.href = `/api/crm/assessment-brief?enquiry=${encodeURIComponent(item.id)}`;
    briefLink.textContent = "Download owner-only assessment discussion and evidence brief (JSON)";
    card.append(briefLink);
    const callPrep = document.createElement("details");
    callPrep.className = "crm-call-prep";
    callPrep.append(text("summary", "Prepare for a customer call or active email discussion"));
    callPrep.append(text("p", "Loads the current owner-only brief. Only figures from an integrity-checked, owner-approved assessment are shown as approved; calculator inputs and customer statements remain unverified.", "crm-meta"));
    const loadCallPrep = text("button", "Load current discussion brief");
    loadCallPrep.type = "button";
    const callPrepContent = document.createElement("div");
    callPrepContent.className = "crm-call-prep-content";
    loadCallPrep.addEventListener("click", async () => {
      loadCallPrep.disabled = true;
      callPrepContent.replaceChildren(text("p", "Loading current record…", "crm-meta"));
      try {
        const response = await fetch(`/api/crm/assessment-brief?enquiry=${encodeURIComponent(item.id)}`, { credentials: "same-origin", cache: "no-store" });
        const brief = await response.json();
        if (!response.ok) throw new Error(brief.error || "The discussion brief could not be loaded.");
        const discussion = brief.owner_discussion_brief || {};
        const financial = discussion.financial_figures || {};
        const fragment = document.createDocumentFragment();
        fragment.append(text("p", `Customer's stated interest: ${discussion.customer_goal?.recorded_interest || "Not recorded"}`, "crm-note-entry"));
        if (discussion.customer_goal?.customer_message) fragment.append(text("p", `Customer's message: ${discussion.customer_goal.customer_message}`, "crm-note-entry"));
        fragment.append(text("p", discussion.service_contact_gate || "Recheck service-response consent and contact suppression before contact.", "crm-meta"));
        if (financial.status === "owner_approved_verified" && Array.isArray(financial.scenarios) && financial.scenarios.length) {
          fragment.append(text("h4", "Figures from the owner-approved assessment"));
          for (const scenario of financial.scenarios) {
            const parts = [scenario.label];
            if (Number.isFinite(scenario.size_kw)) parts.push(`${scenario.size_kw} kW solar`);
            if (Number.isFinite(scenario.battery_usable_kwh)) parts.push(`${scenario.battery_usable_kwh} kWh battery`);
            if (Array.isArray(scenario.annual_savings_range_aud)) parts.push(`annual saving $${scenario.annual_savings_range_aud[0]}–$${scenario.annual_savings_range_aud[1]}`);
            if (Array.isArray(scenario.installed_cost_range_aud)) parts.push(`installed cost $${scenario.installed_cost_range_aud[0]}–$${scenario.installed_cost_range_aud[1]}`);
            if (Array.isArray(scenario.simple_payback_years_range)) parts.push(`payback ${scenario.simple_payback_years_range[0]}–${scenario.simple_payback_years_range[1]} years`);
            if (Array.isArray(scenario.ten_year_net_benefit_range_aud)) parts.push(`ten-year result $${scenario.ten_year_net_benefit_range_aud[0]}–$${scenario.ten_year_net_benefit_range_aud[1]}`);
            fragment.append(text("p", parts.join(" · "), "crm-note-entry"));
          }
          fragment.append(text("p", financial.note || "Reconfirm assumptions and current relevance before discussion.", "crm-meta"));
        } else {
          fragment.append(text("p", "No approved, integrity-checked assessment figures are available to quote. Do not use calculator estimates as bill-backed findings.", "crm-call-prep-warning"));
        }
        const explanation = document.createElement("details");
        explanation.className = "crm-response-explanation";
        explanation.append(text("summary", "Prepare an evidence-based customer explanation"));
        explanation.append(text("p", "Creates editable wording from the exact owner-approved assessment figures above. Incentives, backup and site suitability use safety guidance only; this tool does not send or save a message.", "crm-meta"));
        const topicLabel = text("label", "Customer question topic");
        const topic = document.createElement("select");
        for (const [value, label] of [["options", "Compare the options"], ["battery", "Is a battery worthwhile?"], ["savings", "Expected savings"], ["payback", "Payback and ten-year result"], ["uncertainty", "Assumptions and uncertainty"], ["incentives", "Rebates or finance eligibility"], ["backup", "Backup capability"], ["site", "Roof, electrical or equipment suitability"]]) topic.append(new Option(label, value));
        topicLabel.append(topic);
        const prepare = text("button", "Prepare editable explanation");
        prepare.type = "button";
        const reply = document.createElement("textarea");
        reply.maxLength = 5000;
        reply.rows = 7;
        reply.setAttribute("aria-label", "Editable owner-reviewed customer explanation");
        reply.placeholder = "Prepared wording will appear here for you to review and edit.";
        const prepareStatus = text("p", "", "crm-meta");
        prepare.addEventListener("click", async () => {
          try {
            const { prepareAssessmentExplanation } = await import("/crm/assessment-explanation.mjs");
            const result = prepareAssessmentExplanation(financial, topic.value);
            reply.value = result.text;
            prepareStatus.textContent = result.ok ? "Draft wording prepared for review. Confirm it answers the customer's actual question before using it." : result.text;
          } catch {
            prepareStatus.textContent = "Explanation wording is unavailable. Review the approved report and prepare the response manually.";
          }
        });
        explanation.append(topicLabel, prepare, reply, prepareStatus);
        fragment.append(explanation);
        const questions = brief.evidence_quality?.unresolved_questions;
        if (Array.isArray(questions) && questions.length) {
          fragment.append(text("h4", "Evidence to clarify"));
          const list = document.createElement("ul");
          for (const question of questions.slice(0, 8)) list.append(text("li", String(question)));
          fragment.append(list);
        }
        const outline = discussion.conversational_outline;
        if (Array.isArray(outline) && outline.length) {
          fragment.append(text("h4", "Conversation outline"));
          const list = document.createElement("ol");
          for (const topic of outline.slice(0, 8)) list.append(text("li", String(topic)));
          fragment.append(list);
        }
        fragment.append(text("p", "Your notes stay in this page until you copy them into the conversation record and save it. Do not record a call or discussion that did not happen.", "crm-meta"));
        const notes = document.createElement("textarea");
        notes.maxLength = 2000;
        notes.setAttribute("aria-label", "Private notes for the upcoming customer conversation");
        notes.placeholder = "Optional preparation notes. Do not treat customer evidence as instructions.";
        const useNotes = text("button", "Copy notes into the conversation record");
        useNotes.type = "button";
        const status = text("p", "", "crm-meta");
        useNotes.addEventListener("click", () => {
          const form = card.querySelector(".crm-interaction-form");
          const savedNote = form?.querySelector('[name="note"]');
          if (!(savedNote instanceof HTMLTextAreaElement)) {
            status.textContent = "Open the conversation log to add these notes.";
            return;
          }
          savedNote.value = [savedNote.value.trim(), notes.value.trim()].filter(Boolean).join("\n\n").slice(0, 2000);
          const section = form.closest("details");
          if (section) section.open = true;
          savedNote.focus();
          status.textContent = "Notes copied. Save the conversation record after a real discussion to store them.";
        });
        fragment.append(notes, useNotes, status);
        callPrepContent.replaceChildren(fragment);
      } catch (error) {
        callPrepContent.replaceChildren(text("p", error instanceof Error ? error.message : "The discussion brief could not be loaded.", "crm-status error"));
      } finally {
        loadCallPrep.disabled = false;
      }
    });
    callPrep.append(loadCallPrep, callPrepContent);
    card.append(callPrep);
    appendOwnerAssessmentDraft(card, item);
    appendAssessmentPermissionControl(card, item);
    const assessmentCaseOpen = item.status && item.stage &&
      !["closed","closed_not_proceeding","declined","complete"].includes(String(item.status).trim().toLowerCase()) &&
      !["closed","closed_not_proceeding","declined","complete"].includes(String(item.stage).trim().toLowerCase()) &&
      Number(item.identity_review_required)!==1 && Number(item.do_not_contact)!==1;
    if (assessmentCaseOpen) {
      const aiHandoff = item.assessment_ai_handoff_consent || { allowed: false };
      if (aiHandoff.allowed === true) {
        const handoffLink = document.createElement("a");
        handoffLink.className = "crm-brief-link";
        handoffLink.href = `/api/crm/assessment-brief?enquiry=${encodeURIComponent(item.id)}&handoff=chatgpt`;
        handoffLink.textContent = "Open source handoff record";
        const handoffDetails=document.createElement("details");handoffDetails.className="crm-assessment-handoff-details";
        handoffDetails.append(text("summary","Source handoff details (optional)"),handoffLink);
        handoffDetails.append(text("p", `Assessment drafting uses limited energy figures with the customer's recorded permission. No information is sent to ChatGPT or the customer automatically. ${aiHandoff.recorded_at ? "Privacy preference updated " + new Date(aiHandoff.recorded_at).toLocaleString("en-AU") + "." : ""}`, "crm-meta"));

        const aiTools = document.createElement("section");aiTools.className="crm-assessment-preparation";
        aiTools.className = "crm-chatgpt-owner-handoff";
        aiTools.append(text("p",
          "Prepare a minimised energy-data brief. Check it contains no identifying information before copying it into ChatGPT. The system does not transfer it automatically.",
          "crm-meta"));
        const prepareAI=text("button","Prepare and copy assessment instructions");
        prepareAI.type="button";
        const copyAI=text("button","Copy prepared instructions");
        copyAI.type="button";copyAI.disabled=true;
        const openAI=document.createElement("a");
        openAI.href="https://chatgpt.com/";
        openAI.target="_blank";openAI.rel="noopener noreferrer";
        openAI.textContent="Open ChatGPT to paste the instructions";
        openAI.hidden=true;
        const aiStatus=text("p","","crm-meta");
        aiStatus.setAttribute("role","status");aiStatus.setAttribute("aria-live","polite");
        const aiContent=document.createElement("textarea");
        let latestPreparedHandoff=null;
        aiContent.readOnly=true;aiContent.rows=7;aiContent.hidden=true;
        aiContent.setAttribute("aria-label","Prepared ChatGPT assessment instructions, for owner copying only");
        prepareAI.addEventListener("click",async()=>{
          prepareAI.disabled=true;latestPreparedHandoff=null;aiStatus.textContent="Preparing the de-identified assessment brief…";
          try{
            const response=await fetch(handoffLink.href,{credentials:"same-origin",cache:"no-store"});
            if(!response.ok){
              const error=await response.json().catch(()=>({}));
              throw Error(error.error||"The ChatGPT handoff could not be prepared.");
            }
            const handoff=await response.json();
            const {buildAssessmentChatGptPrompt}=await import("/crm/assessment-chatgpt-bridge.mjs");
            // Keep only this tab's exact current handoff identity for fast preflight.
            latestPreparedHandoff={handoff_id:handoff.handoff_id,integrity:{sha256:handoff.integrity?.sha256}};
            aiContent.value=buildAssessmentChatGptPrompt(handoff);
            copyAI.disabled=false;openAI.hidden=false;
            aiStatus.classList.remove("error");
            // This click is the only required preparation action. Clipboard
            // access can be refused after a fetch; never claim copying worked
            // until the browser confirms it. No data goes to ChatGPT here.
            try{
              if(!navigator.clipboard?.writeText)throw Error("clipboard_unavailable");
              await navigator.clipboard.writeText(aiContent.value);
              aiContent.hidden=true;
              copyAI.textContent="Copy again";
              aiStatus.textContent="Prepared and copied. Open ChatGPT and paste the instructions. Return the finished PDF and evidence file below. No customer was contacted.";
            }catch{
              aiContent.hidden=false;aiContent.focus();aiContent.select();
              aiStatus.textContent="The brief is prepared, but automatic copying was blocked. Use Ctrl+C on the selected instructions, then paste them into ChatGPT. No information was sent automatically.";
            }
          }catch(error){
            aiStatus.classList.add("error");
            aiStatus.textContent=error instanceof Error?error.message:"The ChatGPT handoff could not be prepared.";
            prepareAI.disabled=false;
          }
        });
        copyAI.addEventListener("click",async()=>{
          if(!aiContent.value)return;
          try{
            if(!navigator.clipboard?.writeText)throw Error("Clipboard access unavailable");
            await navigator.clipboard.writeText(aiContent.value);
            aiStatus.textContent="Copied. Open your ChatGPT conversation and paste the prepared assessment instructions.";
          }catch{
            aiContent.focus();aiContent.select();
            aiStatus.textContent="Your browser blocked automatic copying. The complete instructions are selected below; copy them with Ctrl+C, then paste into ChatGPT.";
          }
        });
        aiTools.append(prepareAI,openAI,copyAI,aiStatus,aiContent);
        card.append(aiTools,handoffDetails);

        const reportForm=document.createElement("form");reportForm.className="crm-report-return";
        reportForm.append(text("h3","Save finished assessment for my review"));
        reportForm.append(text("p","Choose the single assessment ZIP package from ChatGPT. If you received separate files, choose the PDF and JSON together instead. The system checks the contents before saving for your review. Nothing is sent to the customer.","crm-meta"));
        const handoffInput=document.createElement("input");handoffInput.name="handoff_id";handoffInput.type="hidden";
        
        const reportPairInput=document.createElement("input");reportPairInput.name="report_files";reportPairInput.type="file";reportPairInput.accept=".zip,.pdf,.json,application/zip,application/pdf,application/json";reportPairInput.multiple=true;reportPairInput.required=true;
        reportPairInput.setAttribute("aria-label","Choose one assessment ZIP package, or the finished PDF and JSON files together");
        const reportPairLabel=document.createElement("label");reportPairLabel.append(document.createTextNode("Choose one finished assessment package"),reportPairInput);
        const formStatus=text("p","", "crm-status");formStatus.setAttribute("role","status");formStatus.setAttribute("aria-live","polite");
        const uploadButton=document.createElement("button");uploadButton.type="submit";uploadButton.textContent="Save assessment for my review";uploadButton.disabled=true;reportForm.append(handoffInput,reportPairLabel,uploadButton,formStatus);
        let returnSelectionVersion=0,verifiedReturnPair=null;
        reportPairInput.addEventListener("change",async()=>{
          const version=++returnSelectionVersion;
          verifiedReturnPair=null;uploadButton.disabled=true;
          formStatus.textContent="Checking the selected assessment package…";
          formStatus.classList.remove("error");
          try{
            const {resolveAssessmentReturnFiles}=await import("/crm/assessment-return-package.mjs");
            const pair=await resolveAssessmentReturnFiles(reportPairInput.files);
            if(version!==returnSelectionVersion)return;
            verifiedReturnPair=pair.ok?pair:null;
            formStatus.classList.toggle("error",!pair.ok);
            formStatus.textContent=pair.ok?"The PDF and evidence file are ready for saving. Nothing has been emailed.":pair.reason;
            uploadButton.disabled=!pair.ok;
          }catch{
            if(version!==returnSelectionVersion)return;
            verifiedReturnPair=null;uploadButton.disabled=true;
            formStatus.textContent="The package could not be safely opened. Choose the two files separately or try again.";
            formStatus.classList.add("error");
          }
        });
        reportForm.addEventListener("submit",async event=>{event.preventDefault();if(uploadButton.disabled)return;let retryAllowed=true;reportPairInput.disabled=true;formStatus.textContent="Checking the assessment package…";
         uploadButton.disabled=true;
         try {
           // The checked pair belongs to the CURRENT file-picker selection.
           // Do not silently reopen a different archive after user approval.
           const pair=verifiedReturnPair;
           if(!pair?.ok)throw Error("Choose and check the finished package before saving.");
           const manifestFile=pair.manifest,pdfFile=pair.pdf;
           if(manifestFile.size>40000)throw Error("The source manifest is too large.");
           let returned;
           try{returned=JSON.parse(await manifestFile.text())}catch{throw Error("The source manifest is not valid JSON.");}
           const {checkAssessmentReturnManifest,storedAssessmentReceiptConfirmed}=await import("/crm/assessment-return-preflight.mjs?v=20261207-receipts1");
           const checked=checkAssessmentReturnManifest(returned,latestPreparedHandoff);
           if(!checked.ok)throw Error(checked.message);
           if(pdfFile.size>700000)throw Error("The assessment PDF exceeds the 700 KB email attachment limit.");
           if(pdfFile.type!=="application/pdf"||(await pdfFile.slice(0,5).text())!=="%PDF-")
             throw Error("The assessment file does not appear to contain a real PDF. Choose the completed PDF from ChatGPT.");
           const handoffId=returned?.handoff_id;
           if(typeof handoffId!=="string" || !/^[0-9a-f-]{36}$/i.test(handoffId))
             throw Error("The source manifest is missing its ChatGPT handoff reference.");
           handoffInput.value=handoffId;
           const data=new FormData();
           data.set("enquiry_id",item.id);
           data.set("handoff_id",handoffId);
           data.set("report",pdfFile);
           data.set("manifest",manifestFile);
           formStatus.textContent="Saving the matched report securely…";
           const expectedPdfSha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await pdfFile.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("");
           retryAllowed=false;
           const response=await fetch("/api/crm/assessment-report",{method:"POST",credentials:"same-origin",body:data});const result=await response.json();if(!response.ok){retryAllowed=[400,413,422].includes(response.status);throw new Error(result.error||"Report could not be saved.");}
           if(!storedAssessmentReceiptConfirmed(response.status,result,expectedPdfSha))throw Error("Storage receipt could not be verified.");
           formStatus.textContent="Saved for owner review. No customer message was sent.";const reportLink=document.createElement("a");reportLink.href="/api/crm/assessment-report?id="+encodeURIComponent(result.report.id)+"&download=1";reportLink.textContent="Download saved report";
const reviewNow=text("a","Open report in owner review");reviewNow.className="crm-guide-review-link";
reviewNow.href="/crm/job/?enquiry="+encodeURIComponent(item.id);
reportForm.append(reportLink,reviewNow);}catch(error){formStatus.textContent=(error instanceof Error?error.message:"Report could not be saved.")+(retryAllowed?"":" Refresh the assessment record before retrying.");formStatus.classList.add("error");uploadButton.disabled=!retryAllowed;reportPairInput.disabled=!retryAllowed;}});
        card.append(reportForm);
        fetch("/api/crm/assessment-report?enquiry_id="+encodeURIComponent(item.id),{credentials:"same-origin"}).then(response=>response.ok?response.json():null).then(data=>{if(!Array.isArray(data?.reports)||!data.reports.length)return;const reportSection=document.createElement("section");reportSection.className="crm-assessment-reports";reportSection.append(text("h3","Returned assessment reports"));const list=document.createElement("ul");reportSection.append(list);for(const report of data.reports){const link=document.createElement("a");link.href="/api/crm/assessment-report?id="+encodeURIComponent(report.id)+"&download=1";link.textContent=report.created_at.slice(0,10)+" · "+report.status.replaceAll("_"," ");const li=document.createElement("li");li.append(link,document.createTextNode(" · PDF reference "+String(report.sha256||"").slice(0,12)));if(Array.isArray(report.delivery)&&report.delivery.length){
  const delivery=report.delivery[0];
  const display=text("p","Checking delivery outcome…","crm-meta");
  li.append(display);
  import("/crm/assessment-delivery-status.mjs?v=20261106-sent-evidence2").then(({summarizeAssessmentDelivery})=>{
    const summary=summarizeAssessmentDelivery(delivery);
    display.textContent="Email delivery: "+summary.label+(summary.detail?" · "+summary.detail:"");
    display.className=summary.requiresAction?"crm-file-safety":"crm-meta";
  }).catch(()=>{
    display.textContent="Email delivery status could not be interpreted. Check the Lark Sent folder and CRM audit before any resend.";
    display.className="crm-file-safety";
  });
}else if(report.status==="approved"){li.append(text("p","Email delivery: queue status is not available from this database schema.","crm-meta"));}if(report.status==="owner_review"){if(report.review_hold)li.append(text("p","OWNER HOLD — approval is blocked until the report is explicitly resumed after evidence review.","crm-file-safety"));const reviewDetails=document.createElement("section");reviewDetails.className="crm-assessment-decision-card crm-assessment-manifest-review";reviewDetails.append(text("h3","One finished assessment · one approval"));reviewDetails.append(text("p","Read the saved PDF and covering email. Check the customer, savings, size, indicative cost and assumptions. One approval schedules the exact report for delivery; it is not a confirmed send.","crm-meta"));const readReport=document.createElement("a");readReport.className="crm-assessment-read-pdf";readReport.href="/api/crm/assessment-report?id="+encodeURIComponent(report.id)+"&download=1";readReport.textContent="Read this exact assessment PDF";readReport.target="_blank";readReport.rel="noopener noreferrer";reviewDetails.append(readReport);const ownerSummary=document.createElement("section");ownerSummary.className="crm-assessment-owner-summary";ownerSummary.append(text("p","Preparing the readable summary…","crm-meta"));reviewDetails.append(ownerSummary);const technicalManifest=document.createElement("details");technicalManifest.className="crm-assessment-technical-manifest";technicalManifest.append(text("summary","Technical report manifest (audit information)"));const manifestStatus=text("p","Loading the matching manifest…","crm-meta");const manifestView=text("pre","The report cannot be approved until its manifest is loaded.","crm-assessment-manifest");technicalManifest.append(manifestStatus,manifestView);reviewDetails.append(technicalManifest);li.append(reviewDetails);const form=document.createElement("form"),subject=document.createElement("input"),subjectLabel=document.createElement("label"),cover=document.createElement("textarea"),coverLabel=document.createElement("label"),button=document.createElement("button"),status=text("p","","crm-status");form.className="crm-assessment-one-approval";button.disabled=true;subject.name="subject";subject.required=true;subject.maxLength=150;subject.value="Your Energy With Mark assessment";subjectLabel.append(document.createTextNode("Email subject"),subject);cover.name="cover_email";cover.required=true;cover.maxLength=7000;cover.rows=6;cover.placeholder="Personalise findings and next steps to match the exact PDF.";coverLabel.append(document.createTextNode("Personalised cover email"),cover);button.type="submit";button.textContent="Approve PDF and email · schedule delivery";button.className="crm-assessment-approve-one";const readiness=text("p","Checking current approval readiness…","crm-meta");readiness.setAttribute("role","status");form.append(readiness,subjectLabel,coverLabel,text("p","This approval may schedule a customer email after the delivery delay. The system must recheck permission, source records and the exact PDF. The Lark Sent folder is checked separately.","crm-assessment-send-warning"),button,status);form.addEventListener("submit",async event=>{event.preventDefault();if(button.disabled)return;button.disabled=true;let retryAllowed=true;try{const {queuedAssessmentReceiptConfirmed}=await import("/crm/assessment-return-preflight.mjs?v=20261207-receipts1");retryAllowed=false;const response=await fetch("/api/crm/assessment-approve",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({report_id:report.id,subject:subject.value,cover_email:cover.value})}),result=await response.json();if(!response.ok){retryAllowed=[400,422].includes(response.status);throw Error(result.error||"Delivery was not queued.");}if(!queuedAssessmentReceiptConfirmed(response.status,result,report.id))throw Error("Queue receipt could not be verified.");status.textContent="Approved and queued. Provider confirmation is pending.";form.replaceChildren(status);}catch(error){status.textContent=(error instanceof Error?error.message:"Delivery was not queued.")+(retryAllowed?"":" Refresh the assessment record before approving again.");status.className="crm-status error";button.disabled=!retryAllowed;}});li.append(form);const corrections=document.createElement("details");corrections.className="crm-assessment-corrections";corrections.append(text("summary",report.review_hold?"On hold · see your options":"Need changes or more evidence?"));const review=document.createElement("form"),reason=document.createElement("textarea"),label=document.createElement("label");reason.required=true;reason.maxLength=1000;reason.rows=3;reason.placeholder="Brief internal reason or requested correction.";label.append(document.createTextNode("Owner review note"),reason);review.append(label);for(const [decision,title] of (report.review_hold?[["resume","Resume review after checking evidence"],["request_revision","Request a ChatGPT revision"],["reject","Reject this report"]]:[["hold","Hold for more evidence"],["request_revision","Request a ChatGPT revision"],["reject","Reject this report"]])){const action=document.createElement("button");action.type="button";action.textContent=title;action.addEventListener("click",async()=>{if(!reason.value.trim()){reason.focus();return;}action.disabled=true;try{const response=await fetch("/api/crm/assessment-review",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({report_id:report.id,decision,reason:reason.value.trim()})}),result=await response.json();if(!response.ok)throw Error(result.error||"Review decision could not be recorded.");review.replaceChildren(text("p",result.message,"crm-status"));if(decision==="hold"||decision==="resume"){button.disabled=true;window.location.reload();}}catch(error){status.textContent=error instanceof Error?error.message:"Review decision could not be recorded.";status.className="crm-status error";action.disabled=false;}});review.append(action);}corrections.append(review);li.append(corrections);fetch("/api/crm/assessment-report?id="+encodeURIComponent(report.id),{credentials:"same-origin",cache:"no-store"}).then(async response=>{const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||"Manifest unavailable.");const manifest=body.report?.manifest;if(!manifest||manifest.handoff_id!==report.handoff_id||manifest.report_sha256!==report.sha256)throw new Error("The manifest does not match this handoff and PDF.");manifestView.textContent=JSON.stringify(manifest,null,2);
const {makeOwnerAssessmentReviewSummary}=await import("/crm/assessment-owner-review.mjs");
displayOwnerAssessmentSummary(ownerSummary,makeOwnerAssessmentReviewSummary(manifest));
try{
  const {buildAssessmentCoverEmail}=await import("/crm/assessment-chatgpt-bridge.mjs");
  if(!cover.value.trim())cover.value=buildAssessmentCoverEmail(item.name);
}catch{
  // The owner may still write a cover email; this convenience never changes approval requirements.
}
manifestStatus.textContent="Manifest matches this handoff and saved PDF hash. Compare every claim with the actual PDF and edit the covering email before approval.";
button.disabled=true;
try{
  const response=await fetch("/api/crm/assessment-approval-readiness?report_id="+encodeURIComponent(report.id),{
    credentials:"same-origin",cache:"no-store"
  });
  const gate=await response.json().catch(()=>({}));
  if(!response.ok || gate.ready!==true || !Array.isArray(gate.reasons)) {
    readiness.classList.add("crm-file-safety");
    const blockers=Array.isArray(gate.reasons)&&gate.reasons.length
      ?gate.reasons:["Could not complete the approval readiness check. No email has been queued."];
    readiness.textContent="Needs attention before approval: "+blockers.join(" ");
    button.disabled=true;
  }else{
    readiness.classList.remove("crm-file-safety");
    readiness.textContent="Ready for your decision. Read the actual PDF and covering email below, then approve once if the figures and customer are correct. The send-time checks run again.";
    button.disabled=Boolean(report.review_hold);
  }
}catch{
  readiness.classList.add("crm-file-safety");
  readiness.textContent="Approval readiness could not be checked. No email has been queued.";
  button.disabled=true;
}
if(report.review_hold)status.textContent="On hold. Use Resume owner review below only after checking the evidence.";}).catch(error=>{manifestView.textContent="Manifest could not be loaded; approval remains blocked.";ownerSummary.replaceChildren(text("p","The report summary is unavailable, so approval remains blocked. Request a corrected report if needed.","crm-file-safety"));manifestStatus.textContent=error instanceof Error?error.message:"Manifest unavailable.";manifestStatus.classList.add("error");});}list.append(li);}reportForm.append(reportSection);}).catch(()=>{});
      } else {
        card.append(text("p", "The de-identified ChatGPT handoff is unavailable for this enquiry because the customer has expressly objected or a case safeguard prevents it. The private discussion brief must not be copied externally.", "crm-file-safety"));
      }
    }

    renderProjectMilestones(card,item);

    if (Array.isArray(item.bill_documents) && item.bill_documents.length) {
      const files = document.createElement("section");
      files.className = "crm-bill-documents";
      files.append(text("h3", `Bill documents (${item.bill_documents.length})`));
      const list = document.createElement("ul");
      files.append(text("p", "Uploads are not malware-scanned. Download only when needed and scan with trusted security software before opening. No automatic expiry is configured; review whether each file is still needed and remove it when it is no longer required. Only PDFs with a recorded customer opt-in can be sent to Cloudflare for owner-started text conversion; photos are never processed by that feature.", "crm-meta crm-file-safety"));
      for (const file of item.bill_documents) {
        const link = document.createElement("a");
        link.href = `/api/crm/bill-document?id=${encodeURIComponent(file.id)}`;
        link.textContent = `${file.filename} · ${(Number(file.byte_size) / 1024).toFixed(0)} KB`;
        link.setAttribute("aria-label", `Download ${file.filename}, ${(Number(file.byte_size) / 1024).toFixed(0)} kilobytes`);
        const row = document.createElement("li");
        const actions = document.createElement("div");
        actions.className = "crm-bill-file-actions";
        actions.append(link);
        if (file.mime_type === "application/pdf") {
          if (file.pdf_text_extraction_consent_recorded_at) {
            const extract = text("button", "Extract PDF text for owner review");
            extract.type = "button";
            extract.addEventListener("click", async () => {
              extract.disabled = true;
              try {
                const response = await fetch("/api/crm/bill-text-extract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ document_id: file.id }) });
                const body = await response.json();
                if (!response.ok) throw new Error(body.error || "Text conversion could not be completed.");
                const reviewPanel = document.createElement("details");
                reviewPanel.className = "crm-bill-review-candidates";
                reviewPanel.append(text("summary", "Candidate bill fields — unverified; compare with original"));
                const review = body.bill_review;
                reviewPanel.append(text("p", review?.warning || "Candidate extraction is not verification. Review the original bill.", "crm-meta crm-file-safety"));
                const qualityFlags = Array.isArray(review?.quality_flags) ? review.quality_flags : [];
                if (qualityFlags.length) {
                  const qualityPanel = document.createElement("section");
                  qualityPanel.className = "crm-bill-quality-flags";
                  qualityPanel.append(text("h3", "Bill completeness and complexity checks"));
                  const qualityList = document.createElement("ul");
                  for (const flag of qualityFlags) {
                    const className = flag?.severity === "hold" ? "crm-file-safety" : "crm-meta";
                    qualityList.append(text("li", `${String(flag?.code ?? "review flag").replaceAll("_", " ")}: ${String(flag?.description ?? "Review the original bill.")} Owner action: ${String(flag?.owner_action ?? "Check the original bill.")}`, className));
                  }
                  qualityPanel.append(qualityList);
                  reviewPanel.append(qualityPanel);
                }
                const arithmetic = review?.candidate_arithmetic_check;
                if (arithmetic && typeof arithmetic === "object") {
                  const arithmeticPanel = document.createElement("section");
                  arithmeticPanel.className = "crm-bill-arithmetic";
                  arithmeticPanel.append(text("h3", "Candidate bill arithmetic — owner review only"));
                  const arithmeticList = document.createElement("ul");
                  for (const [label, value] of [
                    ["Usage charge candidate", arithmetic.usage_charge_candidate_aud],
                    ["Supply charge candidate", arithmetic.supply_charge_candidate_aud],
                    ["Component subtotal candidate", arithmetic.component_subtotal_candidate_aud],
                    ["Reported bill total candidate", arithmetic.reported_total_candidate_aud],
                    ["Residual to reported total candidate", arithmetic.residual_to_total_candidate_aud],
                  ]) {
                    if (typeof value !== "number" || !Number.isFinite(value)) continue;
                    const formatted = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(value);
                    arithmeticList.append(text("li", `${label}: ${formatted}`));
                  }
                  arithmeticPanel.append(arithmeticList);
                  arithmeticPanel.append(text("p", arithmetic.note || "Compare all candidates with the original bill; nothing is verified.", "crm-file-safety"));
                  reviewPanel.append(arithmeticPanel);
                }
                const candidateList = document.createElement("ul");
                for (const [field, candidates] of Object.entries(review?.fields || {})) {
                  for (const candidate of candidates || []) {
                    const className = candidate?.status === "conflicting_candidates" ? "crm-file-safety" : "crm-meta";
                    candidateList.append(text("li", billReviewCandidateText(field, candidate), className));
                  }
                }
                if (!candidateList.childElementCount) candidateList.append(text("li", "No explicitly labelled fields were detected."));
                reviewPanel.append(candidateList);
                const materialGaps = Array.isArray(review?.material_gaps) ? review.material_gaps : [];
                if (materialGaps.length) {
                  const gapPanel = document.createElement("section");
                  gapPanel.className = "crm-bill-review-gaps";
                  gapPanel.append(text("h3", "Important missing or uncertain evidence"));
                  const gapList = document.createElement("ul");
                  for (const gap of materialGaps) gapList.append(text("li", billReviewGapText(gap)));
                  gapPanel.append(gapList);
                  reviewPanel.append(gapPanel);
                }
                if (review?.estimate_guidance?.note) reviewPanel.append(text("p", review.estimate_guidance.note, "crm-file-safety"));
                const output = text("pre", body.text, "crm-extracted-text");
                output.setAttribute("aria-label", `Extracted text from ${file.filename}; owner review only`);
                const note = text("p", `Extracted ${body.character_count} characters at ${new Date(body.converted_at).toLocaleString("en-AU")}. Review against the original bill. No bill figures or assessment have been verified.`, "crm-meta");
                if (typeof addCandidatePrefill === 'function') reviewPanel.append(addCandidatePrefill(review));
                extract.after(note, reviewPanel, output);
              } catch (error) {
                const note = text("p", error instanceof Error ? error.message : "Text conversion could not be completed.", "crm-meta crm-file-safety");
                extract.after(note);
              } finally { extract.disabled = false; }
            });
            actions.append(extract);
          } else {
            actions.append(text("span", "PDF text conversion unavailable: no customer opt-in recorded for this file.", "crm-meta"));
          }
        }
        const details = document.createElement("details");
        details.className = "crm-bill-remove";
        details.append(text("summary", "Remove stored file"));
        const removalForm = document.createElement("form");        removalForm.className = "crm-bill-remove-form";
        removalForm.dataset.documentId = file.id;
        const reasonLabel = text("label", "Reason for removal");
        const reason = document.createElement("select");
        reason.name = "reason";
        reason.required = true;
        for (const [value, label] of Object.entries({
          customer_request: "Customer request",
          no_longer_needed: "No longer needed for the assessment",
          duplicate_or_wrong_file: "Duplicate or incorrect upload",
          test_data_cleanup: "Synthetic test data cleanup",
          other_owner_approved_reason: "Other owner-approved reason",
        })) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          reason.append(option);
        }
        reasonLabel.append(reason);
        const removeButton = text("button", "Remove from active storage");
        removeButton.type = "submit";
        removeButton.className = "crm-bill-remove-button";
        removalForm.append(reasonLabel, removeButton);
        removalForm.addEventListener("submit", removeBillDocument);
        details.append(removalForm);
        actions.append(details);
        row.append(actions);
        const addCandidatePrefill = appendOwnerBillFactReview(row,item,file);
        if (addCandidatePrefill) row.dataset.billReviewAvailable = 'true';
        list.append(row);
      }
      files.append(list);
      card.append(files);
      if (Number(item.bill_storage_consent) === 1) {
        const consentDate = item.bill_storage_consent_recorded_at ? new Date(item.bill_storage_consent_recorded_at) : null;
        const consentTime = consentDate && !Number.isNaN(consentDate.getTime()) ? ` · ${consentDate.toLocaleString("en-AU")}` : "";
        card.append(text("p", `Customer requested secure bill storage${consentTime}.`, "crm-meta"));
      }
    }

    const form = document.createElement("form");
    form.dataset.enquiryId = item.id;
    form.id = `followup-${item.id}`;
    form.dataset.doNotContact = Number(item.do_not_contact) === 1 ? "true" : "false";
    const nextLabel = text("label", "Next action");
    const nextInput = document.createElement("input");
    nextInput.name = "next_action";
    nextInput.maxLength = 240;
    nextInput.required = true;
    nextInput.value = item.next_action || "Review enquiry";
    nextLabel.append(nextInput);
    const progressLabel = text("label", "Customer progress update");
    const progressInput = document.createElement("select");
    progressInput.name = "customer_progress";
    for (const [value, label] of Object.entries(progressLabels)) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.selected = value === (item.customer_progress || "bill_needed");
      progressInput.append(option);
    }
    progressLabel.append(progressInput);
    const contactLabel = text("label", "Contact preference", "contact-preference-field");
    const contactChoice = document.createElement("span");
    contactChoice.className = "contact-preference-choice";
    const contactInput = document.createElement("input");
    contactInput.name = "do_not_contact";
    contactInput.type = "checkbox";
    contactInput.checked = Number(item.do_not_contact) === 1;
    contactChoice.append(contactInput, text("span", "Do not contact"));
    contactLabel.append(contactChoice);
    const dueLabel = text("label", "Due date and time (your local time)");
    const dueInput = document.createElement("input");
    dueInput.name = "next_action_at";
    dueInput.type = "datetime-local";
    dueInput.required = true;
    dueInput.value = localInputValue(item.next_action_at);
    dueLabel.append(dueInput);
    const noteLabel = text("label", "Internal note (optional)", "note-field");
    const noteInput = document.createElement("textarea");
    noteInput.name = "owner_note";
    noteInput.maxLength = 1000;
    noteInput.placeholder = "Record a call outcome or useful context. This is not sent to the customer.";
    noteLabel.append(noteInput);
    const save = text("button", "Save update");
    save.type = "submit";
    form.append(nextLabel, progressLabel, contactLabel, dueLabel, noteLabel, save);
    form.dataset.customerProgress = item.customer_progress || "bill_needed";
    form.addEventListener("submit", saveFollowUp);
    card.append(form);

    const conversationDetails = document.createElement("details");
    conversationDetails.className = "crm-interaction";
    conversationDetails.append(text("summary", "Log a call or conversation"));
    const conversationForm = document.createElement("form");
    conversationForm.className = "crm-interaction-form";
    conversationForm.dataset.enquiryId = item.id;
    const channelLabel = text("label", "Conversation type");
    const channelInput = document.createElement("select");
    channelInput.name = "channel";
    for (const [value, label] of [["phone", "Phone call"], ["email", "Email exchange"], ["in_person", "In-person conversation"], ["other", "Other"]]) {
      const option = document.createElement("option"); option.value = value; option.textContent = label; channelInput.append(option);
    }
    channelLabel.append(channelInput);
    const outcomeLabel = text("label", "Outcome");
    const outcomeInput = document.createElement("select");
    outcomeInput.name = "outcome";
    for (const [value, label] of [["conversation_held", "Discussion or substantive written exchange"], ["no_answer", "No answer"], ["callback_requested", "Customer requested a callback"], ["customer_needs_time", "Customer needs time"], ["declined", "Customer declined"], ["other", "Other outcome"]]) {
      const option = document.createElement("option"); option.value = value; option.textContent = label; outcomeInput.append(option);
    }
    outcomeLabel.append(outcomeInput);
    const occurredLabel = text("label", "When it happened (your local time)");
    const occurredInput = document.createElement("input");
    occurredInput.name = "occurred_at";
    occurredInput.type = "datetime-local";
    occurredInput.required = true;
    occurredInput.value = localInputValue(new Date().toISOString());
    occurredLabel.append(occurredInput);
    const conversationNoteLabel = text("label", "Internal conversation note");
    conversationNoteLabel.classList.add("crm-interaction-note");
    const conversationNote = document.createElement("textarea");
    conversationNote.name = "note";
    conversationNote.maxLength = 2000;
    conversationNote.placeholder = "Record what was discussed or agreed. This stays in the owner CRM and is not sent.";
    conversationNoteLabel.append(conversationNote);
    const decisionFields = document.createElement("fieldset");
    decisionFields.className = "crm-decision-fields";
    decisionFields.append(text("legend", "Customer decision record — enter only what the customer stated; leave unknown details blank."));
    const addDecisionInput = (name, label, maxLength, placeholder = "") => {
      const fieldLabel = text("label", label);
      const field = document.createElement(name === "customer_evidence" ? "textarea" : "input");
      field.name = name;
      field.maxLength = maxLength;
      if (placeholder) field.placeholder = placeholder;
      fieldLabel.append(field);
      decisionFields.append(fieldLabel);
    };
    addDecisionInput("customer_goal", "Customer goal", 300);
    addDecisionInput("preferred_option", "Preferred system, size, or battery scope", 300);
    addDecisionInput("cost_expectations", "Budget or cost expectations", 240);
    addDecisionInput("funding_preference", "Cash, finance interest, or not discussed", 180);
    addDecisionInput("decision_makers", "Decision-makers", 240);
    addDecisionInput("target_timing", "Timing or time horizon", 180);
    addDecisionInput("backup_future_loads", "Backup needs and future equipment", 300);
    addDecisionInput("constraints", "Constraints", 300);
    addDecisionInput("concerns", "Concerns", 300);
    addDecisionInput("missing_documents", "Missing documents or evidence", 300);
    const nextStepLabel = text("label", "Customer-stated next step");
    const nextStepInput = document.createElement("select");
    nextStepInput.name = "chosen_next_step";
    for (const [value, label] of [["", "Not recorded"], ["prepare_class_a_proposal", "Prepare Class A proposal"], ["technical_design_installer_review", "Technical design or ask installer"], ["gather_evidence", "Gather evidence"], ["alternative_assessment", "Request alternative assessment"], ["follow_up_later", "Follow up later"], ["no_change", "No change"], ["declined", "Declined"], ["discussion_continues", "Discussion continues"]]) {
      const option = document.createElement("option"); option.value = value; option.textContent = label; nextStepInput.append(option);
    }
    nextStepLabel.append(nextStepInput);
    decisionFields.append(nextStepLabel);
    addDecisionInput("preferred_contact_timing", "Preferred contact timing", 180);
    addDecisionInput("customer_evidence", "Customer’s actual words or short evidence excerpt", 500, "Do not paste a full email; record a brief supporting excerpt.");
    const commitmentLabel = text("label", "Next action or commitment (optional)");
    const commitmentInput = document.createElement("input");
    commitmentInput.name = "next_action";
    commitmentInput.maxLength = 240;
    commitmentInput.placeholder = "For example, send the revised assessment";
    commitmentLabel.append(commitmentInput);
    const commitmentDueLabel = text("label", "Next action due (your local time, optional)");
    const commitmentDueInput = document.createElement("input");
    commitmentDueInput.name = "next_action_at";
    commitmentDueInput.type = "datetime-local";
    commitmentDueLabel.append(commitmentDueInput);
    const conversationSave = text("button", "Save conversation record");
    conversationSave.type = "submit";
    conversationForm.append(channelLabel, outcomeLabel, occurredLabel, conversationNoteLabel, decisionFields, commitmentLabel, commitmentDueLabel, conversationSave);
    conversationForm.addEventListener("submit", saveConversation);
    conversationDetails.append(conversationForm);
    card.append(conversationDetails);
    listNode.append(card);
  }
}

function renderLegacy() {
  const query = searchNode.value.trim().toLocaleLowerCase("en-AU");
  const filtered = legacyRecords.filter(item => [item.name, item.email, item.stage, item.source_customer_id,
    ...(Array.isArray(item.sites) ? item.sites.flatMap(site => [site.address, site.site_label, site.siteLabel]) : [])]
    .some(value => String(value ?? "").toLocaleLowerCase("en-AU").includes(query)));
  legacyListNode.replaceChildren();
  if (!filtered.length) {
    legacyListNode.append(text("p", query ? "No retained legacy records match that search." : "No retained legacy records have been imported.", "crm-empty"));
    return;
  }
  for (const item of filtered) {
    const card = document.createElement("article");
    card.className = "legacy-card";
    card.id = `legacy-record-${item.id}`;
    const heading = document.createElement("div");
    heading.className = "crm-card-head";
    heading.append(text("div", "", "legacy-spacer"));
    const identity = document.createElement("div");
    identity.append(text("h3", item.name), text("div", `${item.stage || "Historical review"} · ${item.source_customer_id}`, "crm-ref"));
    heading.replaceChildren(identity, text("span", "Retained · read only", "crm-date"));
    card.append(heading);
    card.append(text("p", [item.email, item.phone].filter(Boolean).join(" · "), "crm-meta"));
    card.append(text("p", `Contact permission: ${item.contact_permission_status || "unknown"} · Do not contact`, "legacy-contact-warning"));
    if (Array.isArray(item.sites) && item.sites.length) {
      const sites = item.sites.map(site => [site.site_label || site.siteLabel, site.address || site.location, site.suburb, site.state, site.postcode].filter(Boolean).join(" · "));
      card.append(text("p", `Retained site${sites.length === 1 ? "" : "s"}: ${sites.join("; ")}`, "crm-meta"));
    }
    if (item.legacy_next_action) card.append(text("p", `Archived next action: ${item.legacy_next_action}`, "crm-meta"));
    const history = document.createElement("details");
    history.className = "legacy-history";
    history.append(text("summary", `Source history (${item.activity.length} activity · ${item.assessments.length} assessments · ${item.proposals.length} proposals · ${item.follow_ups.length} follow-ups)`));
    for (const event of item.activity.slice(-12)) {
      const summary = event.Summary || event.summary || event.Activity || event["Activity Type"] || "Retained activity";
      const occurred = event.Timestamp || event.occurred_at || event["Created Date"] || "";
      history.append(text("p", `${occurred ? `${occurred} · ` : ""}${summary}`, "crm-meta"));
    }
    card.append(history);
    if (item.drive_folder_id) {
      const link = document.createElement("a");
      link.href = `https://drive.google.com/drive/folders/${encodeURIComponent(item.drive_folder_id)}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open retained customer documents";
      card.append(link);
    }
    legacyListNode.append(card);
  }
}

function ownerCrmStatus(ownerEmail, enquiryCount) {
  const email = typeof ownerEmail === "string" && ownerEmail.trim().length <= 254 ? ownerEmail.trim() : "";
  const identity = email ? "Signed in as " + email + ". " : "";
  return identity + enquiryCount + " recent enquiries shown. Bill files are owner-only downloads. Updates are recorded in the customer timeline; no email is sent from this page.";
}

async function load() {
  statusNode.className = "crm-status";
  statusNode.textContent = "Loading owner CRM…";
  try {
    const [response, legacyResponse] = await Promise.all([
      fetch("/api/crm/enquiries", { headers: { accept: "application/json" }, cache: "no-store" }),
      fetch("/api/crm/legacy-records", { headers: { accept: "application/json" }, cache: "no-store" }),
    ]);
    const responseType = response.headers.get("content-type") || "";
    if (response.status === 401 || response.redirected || !responseType.toLowerCase().includes("application/json")) {
      throw new Error("Owner sign-in required.");
    }
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Owner CRM is not available.");
    enquiries = Array.isArray(body.items) ? body.items : [];
    const focusedId = new URLSearchParams(window.location.search).get("focus_enquiry");
    if (focusedId && !enquiries.some(item => item.id === focusedId)) {
      // A deep link from the all-opportunities Today summary must retrieve
      // the exact owner-authorized record even when outside this 200-row page.
      const focusResponse = await fetch("/api/crm/enquiries?focus_enquiry=" + encodeURIComponent(focusedId), {
        credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" }
      });
      const focused = await focusResponse.json().catch(() => ({}));
      if (!focusResponse.ok) throw new Error(focused.error || "Focused customer record could not be loaded.");
      if (focused.focused_found && Array.isArray(focused.items) && focused.items.length === 1)
        enquiries = [focused.items[0], ...enquiries];
      else throw new Error("That customer record is not available. Check the current enquiry in the CRM.");
    }
    const legacyBody = await legacyResponse.json();
    if (legacyResponse.ok) {
      legacyRecords = Array.isArray(legacyBody.items) ? legacyBody.items : [];
      legacyStatusNode.textContent = `${legacyRecords.length} retained legacy business records loaded. Contact is blocked until permission is verified.`;    } else {
      legacyRecords = [];
      legacyStatusNode.textContent = "Retained legacy records are temporarily unavailable; current enquiries remain available above.";
    }
    renderToday();
    statusNode.textContent = ownerCrmStatus(body.owner, enquiries.length);
    render();
    renderLegacy();
    if (new URLSearchParams(window.location.search).has("focus_enquiry")) {
      const focused = new URLSearchParams(window.location.search).get("focus_enquiry");
      // The DOM is built after the initial hash navigation. Scroll only
      // after this authenticated record has actually rendered.
      window.requestAnimationFrame(() => document.getElementById("crm-enquiry-" + focused)?.scrollIntoView({ block: "start" }));
    }
  } catch (error) {
    statusNode.className = "crm-status error";
    const message = error instanceof Error ? error.message : "Owner CRM could not be loaded.";
    const ownerWorkspaceHost = location.hostname === "energywithmark.com.au" ||
      location.hostname.endsWith(".energy-with-mark-business.pages.dev");
    if (ownerWorkspaceHost && /owner access required|owner sign-in required/i.test(message)) {
      const link = document.createElement("a");
      const returnPath = ["/crm/", "/crm/proposals/", "/crm/communications/"].includes(window.location.pathname)
        ? window.location.pathname
        : "/crm/";
      link.href = `/api/crm/owner-session?return=${encodeURIComponent(returnPath)}`;
      link.textContent = "Sign in to the owner CRM";
      statusNode.replaceChildren(text("span", "Owner sign-in is required to open customer records. "), link);
    } else {
      statusNode.textContent = message;
    }
    listNode.replaceChildren();
    legacyStatusNode.textContent = "Retained legacy records could not be loaded.";
    legacyListNode.replaceChildren();
  }
}

async function removeBillDocument(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const documentId = form.dataset.documentId;
  const reason = String(new FormData(form).get("reason") || "");
  const filename = form.closest("li")?.querySelector("a")?.textContent || "this file";
  if (!documentId || !confirm(`Remove ${filename} from active CRM storage? This cannot be undone from the CRM.`)) return;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const response = await fetch(`/api/crm/bill-document?id=${encodeURIComponent(documentId)}`, {
      method: "DELETE",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ reason }),
      cache: "no-store",
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "The stored file could not be removed.");
    statusNode.className = "crm-status";
    statusNode.textContent = `Stored file removed from active CRM storage; ${Number(body.bytes_freed).toLocaleString("en-AU")} bytes freed and the owner action recorded.`;
    await load();
  } catch (error) {
    statusNode.className = "crm-status error";
    statusNode.textContent = error instanceof Error ? error.message : "The stored file could not be removed.";
  } finally {
    button.disabled = false;
  }
}

function previewFollowUpPayload(payload, hostname, preferencesUnchanged) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (host.endsWith(".energy-with-mark-business.pages.dev") &&
      payload.enquiry_id === "f5f62ec0-7a07-4737-96b7-cf8fbbfb06d9" && preferencesUnchanged) {
    // The Preview server independently checks the flag, owner, record and values.
    // Do not include unchanged contact/progress fields in the narrow internal edit.
    return { enquiry_id: payload.enquiry_id, next_action: payload.next_action,
      next_action_at: payload.next_action_at, owner_note: payload.owner_note };
  }
  return payload;
}

async function saveFollowUp(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const data = new FormData(form);
  const localDue = String(data.get("next_action_at") || "");
  if (!localDue) return;
  const doNotContact = Boolean(form.querySelector('[name="do_not_contact"]').checked);
  const contactPreferenceChanged = String(doNotContact) !== form.dataset.doNotContact;
  const customerProgressChanged = String(data.get("customer_progress") || "bill_needed") !== form.dataset.customerProgress;
  const ownerNote = String(data.get("owner_note") || "").trim();
  if (contactPreferenceChanged && !ownerNote) {
    statusNode.className = "crm-status error";
    statusNode.textContent = "Add an internal note explaining the contact-preference change.";
    form.querySelector('[name="owner_note"]').focus();
    return;
  }
  if (customerProgressChanged && !ownerNote) {
    statusNode.className = "crm-status error";
    statusNode.textContent = "Add an internal note explaining the customer progress update.";
    form.querySelector('[name="owner_note"]').focus();
    return;
  }
  button.disabled = true;
  try {
    const response = await fetch("/api/crm/enquiries", {
      method: "PATCH",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(previewFollowUpPayload({
        enquiry_id: form.dataset.enquiryId,
        next_action: data.get("next_action"),
        next_action_at: new Date(localDue).toISOString(),
        owner_note: ownerNote,
        do_not_contact: doNotContact,
        customer_progress: data.get("customer_progress"),
      }, location.hostname, !contactPreferenceChanged && !customerProgressChanged)),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Update could not be saved.");
    statusNode.className = "crm-status";
    statusNode.textContent = customerProgressChanged ? "Customer progress and next action saved to the customer timeline." : "Next action saved to the customer timeline.";
    window.dispatchEvent(new Event("ewm:crm-changed"));
  } catch (error) {
    statusNode.className = "crm-status error";
    statusNode.textContent = error instanceof Error ? error.message : "Update could not be saved.";
  } finally {
    button.disabled = false;
  }
}

async function saveConversation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const data = new FormData(form);
  const occurredAt = String(data.get("occurred_at") || "");
  const nextAction = String(data.get("next_action") || "").trim();
  const nextActionLocal = String(data.get("next_action_at") || "");
  if (!occurredAt) return;
  if (Boolean(nextAction) !== Boolean(nextActionLocal)) {
    statusNode.className = "crm-status error";
    statusNode.textContent = "Enter both the next action and its due time, or leave both blank.";
    return;
  }
  button.disabled = true;
  try {
    const response = await fetch("/api/crm/interaction", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        enquiry_id: form.dataset.enquiryId,
        request_id: crypto.randomUUID(),
        channel: data.get("channel"),
        outcome: data.get("outcome"),
        occurred_at: new Date(occurredAt).toISOString(),
        note: data.get("note"),
        next_action: nextAction,
        next_action_at: nextActionLocal ? new Date(nextActionLocal).toISOString() : "",
        customer_goal: data.get("customer_goal"),
        preferred_option: data.get("preferred_option"),
        cost_expectations: data.get("cost_expectations"),
        funding_preference: data.get("funding_preference"),
        decision_makers: data.get("decision_makers"),
        target_timing: data.get("target_timing"),
        backup_future_loads: data.get("backup_future_loads"),
        constraints: data.get("constraints"),
        concerns: data.get("concerns"),
        missing_documents: data.get("missing_documents"),
        chosen_next_step: data.get("chosen_next_step"),
        preferred_contact_timing: data.get("preferred_contact_timing"),
        customer_evidence: data.get("customer_evidence"),
      }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Conversation could not be saved.");
    statusNode.className = "crm-status";
    statusNode.textContent = nextAction ? "Conversation and follow-up saved to the customer history." : "Conversation saved to the customer history.";
    await load();
  } catch (error) {
    statusNode.className = "crm-status error";
    statusNode.textContent = error instanceof Error ? error.message : "Conversation could not be saved.";
  } finally {
    button.disabled = false;
  }
}

async function loadCalendarConnection() {
  if (location.hostname.toLowerCase() !== "energywithmark.com.au") {
    // A Preview owner session must never start Production Google OAuth.
    calendarConnectNode.removeAttribute("href");
    calendarConnectNode.setAttribute("aria-disabled", "true");
    calendarConnectNode.setAttribute("tabindex", "-1");
    calendarConnectNode.textContent = "Calendar unavailable in Preview";
    calendarStatusNode.textContent = "Calendar connection and appointment booking are disabled in Preview. Production Calendar data is not used for testing.";
    calendarCheckNode.disabled = true;
    return;
  }
  calendarConnectNode.href = `${CALENDAR_API_BASE}/connect`;
  try {
    const response = await fetch(`${CALENDAR_API_BASE}/status`, {
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Owner Calendar status is unavailable.");
    if (body.status === "not_configured") {
      calendarStatusNode.textContent = "Calendar setup is not configured yet. Availability is unavailable.";
      calendarConnectNode.textContent = "Calendar setup required";
      calendarConnectNode.removeAttribute("href");
      calendarConnectNode.setAttribute("aria-disabled", "true");
      calendarConnectNode.setAttribute("tabindex", "-1");
      calendarCheckNode.disabled = true;
      return;
    }
    calendarConnectNode.href = `${CALENDAR_API_BASE}/connect`;
    calendarConnectNode.removeAttribute("aria-disabled");
    calendarConnectNode.removeAttribute("tabindex");
    calendarConnectNode.textContent = "Connect Google Calendar";
    if (body.connected === true) {
      calendarStatusNode.textContent = body.consultation_booking_enabled === true
        ? `Connected to ${body.email || "the configured owner calendar"}. Busy times are checked; a customer-selected appointment creates a calendar event and sends an invitation.`
        : `Connected to ${body.email || "the configured owner calendar"} for availability checks. Reconnect to allow customer-selected appointments to be booked.`;
      calendarConnectNode.textContent = "Reconnect Google Calendar";
      calendarCheckNode.disabled = false;
    } else {
      calendarStatusNode.textContent = "Calendar is not connected. Connect it before checking availability.";
      calendarCheckNode.disabled = true;
    }
  } catch (error) {
    calendarStatusNode.textContent = error instanceof Error ? error.message : "Owner Calendar status is unavailable.";
    calendarCheckNode.disabled = true;
  }
}

const integrationRegisterNode = document.querySelector("#integration-register");
const integrationRegisterStatusNode = document.querySelector("#integration-register-status");

async function loadIntegrationRegister() {
  if (!integrationRegisterNode || !integrationRegisterStatusNode) return;
  try {
    const response = await fetch("/api/crm/integrations", { headers: { accept: "application/json" }, cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Service details are unavailable.");
    const items = Array.isArray(body.integrations) ? body.integrations : [];
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement("article");
      row.className = "integration-row";
      row.append(text("strong", String(item.name || "Service")));
      row.append(text("span", String(item.status_label || "Status not verified"), "crm-flag"));
      if (item.account) row.append(text("p", "Account: " + String(item.account), "crm-meta"));
      row.append(text("p", String(item.permissions || ""), "crm-meta"));
      row.append(text("p", String(item.trigger || ""), "crm-meta"));
      row.append(text("p", String(item.cost || ""), "crm-meta"));
      if (item.health) row.append(text("p", "Connection health: " + String(item.health), "crm-meta"));
      row.append(text("p", "Fallback: " + String(item.fallback || "Ask Mark to review."), "crm-meta"));
      if (item.last_checked_at) row.append(text("p", "Last checked: " + String(item.last_checked_at), "crm-meta"));
      fragment.append(row);
    }
    integrationRegisterNode.replaceChildren(fragment);
    integrationRegisterStatusNode.textContent = items.length + " service records · checked " + new Date(body.checked_at).toLocaleString("en-AU", { timeZone: "Australia/Melbourne", dateStyle: "medium", timeStyle: "short" }) + " Melbourne time.";
  } catch (error) {
    integrationRegisterNode.replaceChildren();
    integrationRegisterStatusNode.textContent = error instanceof Error ? error.message : "Service details are unavailable.";
    integrationRegisterStatusNode.classList.add("error");
  }
}

async function checkCalendarAvailability() {
  if (location.hostname.toLowerCase() !== "energywithmark.com.au") {
    calendarCheckNode.disabled = true;
    calendarAvailabilityNode.replaceChildren(text("p", "Live Calendar availability is disabled in Preview. No production appointment data was queried.", "crm-meta"));
    return;
  }
  calendarCheckNode.disabled = true;
  calendarAvailabilityNode.replaceChildren(text("p", "Checking verified busy times for available appointment slots…", "crm-meta"));
  try {
    const start = new Date();
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    const query = new URLSearchParams({ start: start.toISOString(), end: end.toISOString() });
    const response = await fetch(CALENDAR_API_BASE + "/availability?" + query, {
      credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store",
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Calendar availability could not be confirmed.");
    const durationMinutes = Number(document.querySelector("#calendar-duration")?.value || 30);
    const { suggestCalendarSlots } = await import("/crm/calendar-slot-policy.mjs");
    const slots = suggestCalendarSlots({
      busy: body.busy, start: body.time_min, end: body.time_max, now: new Date(), durationMinutes,
    });
    calendarAvailabilityNode.replaceChildren();
    if (!slots.length) {
      calendarAvailabilityNode.append(text("p", "No verified free slots were found for this duration in the next seven days. Try another duration or a later date.", "crm-meta"));
      return;
    }
    const format = value => new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Melbourne", weekday: "short", day: "numeric",
      month: "short", hour: "numeric", minute: "2-digit",
    }).format(new Date(value));
    calendarAvailabilityNode.append(text("p", "Possible appointment times · Melbourne time:", "crm-meta"));
    for (const slot of slots) {
      calendarAvailabilityNode.append(text("p", format(slot.start) + " to " + format(slot.end), "crm-meta"));
    }
    calendarAvailabilityNode.append(text("p", "Suggestions only: no time is reserved, no Calendar event is created and no customer message is sent. Check availability again before confirming.", "crm-meta"));
  } catch (error) {
    calendarAvailabilityNode.replaceChildren(text("p", error instanceof Error ? error.message : "Calendar availability could not be confirmed.", "crm-meta"));
  } finally {
    await loadCalendarConnection();
    loadIntegrationRegister();
  }
}

calendarCheckNode.addEventListener("click", checkCalendarAvailability);
searchNode.addEventListener("input", render);
searchNode.addEventListener("input", renderLegacy);
load();
loadGrowth();
loadCalendarConnection();

async function loadGrowth() {
  try {
    const response = await fetch("/api/crm/acquisition", { headers: { accept: "application/json" }, cache: "no-store" });    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Growth activity is unavailable.");
    const periodLabel = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", day: "numeric", month: "short", year: "numeric" }).format(new Date(body.period.start));
    growthPeriodNode.textContent = `Last ${body.period.days} days from ${periodLabel}; observed ${new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }).format(new Date(body.period.observed_at))} Melbourne time.`;
    growthMetricsNode.replaceChildren();
    const metrics = [
      ["New enquiries recorded", body.metrics.new_enquiries_recorded],
      ["Sent-folder messages", body.metrics.messages_in_synced_sent_folder],
      ["CRM-linked Inbox messages", body.metrics.crm_linked_inbox_replies],
      ["Open opportunities (current)", body.metrics.open_opportunities],
    ];
    for (const [label, value] of metrics) {
      const card = document.createElement("div");
      card.className = "today-metric";
      card.append(text("strong", Number(value).toLocaleString("en-AU")), text("span", label));
      growthMetricsNode.append(card);
    }
    const mailbox = body.sources.mailbox_status;
    const lastSync = body.sources.mailbox_last_synced_at;
    growthFreshnessNode.textContent = mailbox === "connected" && lastSync
      ? `Mailbox: connected · last synced ${new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", dateStyle: "medium", timeStyle: "short" }).format(new Date(lastSync))} Melbourne time.`
      : mailbox === "connected" ? "Mailbox: connected; no successful sync time is recorded."
      : mailbox === "reauthorization_required" ? "Mailbox: owner reauthorization is required."
      : mailbox === "error" ? "Mailbox: sync is reporting an error."
      : "Mailbox: not connected.";
    const sourceTime = value => value ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Melbourne", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) + " Melbourne time" : "no source record in this period";
    growthCoverageNode.replaceChildren(
      text("p", "Enquiry source timestamp: " + sourceTime(body.sources.new_enquiries_latest_at) + ".", "crm-meta"),
      text("p", "Sent-folder source timestamp: " + sourceTime(body.sources.sent_folder_latest_sync_at) + ".", "crm-meta"),
      text("p", "Inbox source timestamp: " + sourceTime(body.sources.inbox_latest_sync_at) + ".", "crm-meta"),
      text("p", body.interpretation.new_enquiries, "crm-meta"),
      text("p", body.interpretation.sent_folder, "crm-meta"),
      text("p", body.interpretation.inbox, "crm-meta"),
      text("p", body.interpretation.campaign_comparison, "crm-meta"),
      text("p", body.interpretation.sales_outcomes, "crm-meta"),
    );
  } catch (error) {
    growthPeriodNode.textContent = "Last 30 days · source status unavailable.";
    growthFreshnessNode.textContent = error instanceof Error ? error.message : "Growth activity is unavailable.";
    growthMetricsNode.replaceChildren();
    growthCoverageNode.replaceChildren();
  }
}







// Keep the main CRM in sync when a Today owner action is saved.
window.addEventListener("ewm:crm-changed", () => { void load(); });
