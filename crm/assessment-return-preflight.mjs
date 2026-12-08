// Workflow 3.9: self-describing returned-report contract.
// This client preflight is helpful validation only; the server remains authoritative.
export const DECISION_ANSWER_KEYS = Object.freeze([
  "current_electricity_position","annual_savings","suitable_system_size",
  "indicative_installed_cost","possible_government_support","no_change_comparison",
  "ten_year_outcome","payback","recommendation","uncertainty"
]);
export const REPORT_SECTIONS = Object.freeze([
  "current_position","decision_answers","scenario_comparison","incentives",
  "uncertainty","proposal_evidence"
]);
export const SAFE_EVIDENCE_METHODS = Object.freeze([
  "photo_from_ground","bill_or_document","owner_assisted","installer_only",
  "reply_with_existing_document","none"
]);
const marker = "[REPLACE:";
const bounded=(value,min=8,max=1200)=>typeof value==="string"&&value.trim().length>=min&&value.trim().length<=max;
function missingMarkers(value) {
  if(typeof value==="string")return value.includes(marker);
  if(Array.isArray(value))return value.some(missingMarkers);
  if(value&&typeof value==="object")return Object.values(value).some(missingMarkers);
  return false;
}
const unsafeAction=/(?:climb|scale)\s+(?:a|the|any)?\s*roof|(?:remove|open)\s+(?:the|an|any)?\s*(?:electrical|meter|switchboard)\s*(?:cover|panel)|(?:expose|touch)\s+(?:live|electrical)\s*(?:wires|cables|terminals)/i;
export function makeAssessmentManifestContract(handoff) {
  if(!handoff || handoff.schema!=="ewm-chatgpt-assessment-draft-handoff/v1" ||
     !/^[0-9a-f-]{36}$/i.test(String(handoff.handoff_id||"")) ||
     !/^[a-f0-9]{64}$/i.test(String(handoff.integrity?.sha256||"")))
    throw new Error("A valid CRM assessment handoff is needed before creating a manifest.");
  return {
    schema:"ewm-chatgpt-assessment-manifest/v1",
    handoff_id:handoff.handoff_id,
    handoff_sha256:handoff.integrity.sha256,
    decision_answers:Object.fromEntries(DECISION_ANSWER_KEYS.map(key=>[
      key,marker+" complete this answer from the available evidence; state what is unknown]"
    ])),
    report_sections:[...REPORT_SECTIONS],
    scenario_comparison:[
      {kind:"no_change",label:"No change",
       outcome_summary:marker+" explain baseline and its limitations without inventing a forecast]"},
      {kind:"solar",label:"Solar option, subject to suitability",
       outcome_summary:marker+" give a qualified solar comparison using only supported inputs]"}
    ],
    assumptions:[],
    proposal_readiness:{
      received_evidence:[],
      requested_evidence:[],
      installer_only_checks:[],
      customer_note:marker+" explain in plain language which safe checks are still required]"
    }
  };
}
export function checkAssessmentReturnManifest(manifest, expectedHandoff=null) {
  if(!manifest || typeof manifest!=="object" || Array.isArray(manifest))
    return {ok:false,message:"The returned manifest must be a JSON object."};
  if(manifest.schema!=="ewm-chatgpt-assessment-manifest/v1")
    return {ok:false,message:"The manifest has the wrong format. Ask ChatGPT to follow the exact JSON example in the prepared instructions."};
  if(!/^[0-9a-f-]{36}$/i.test(String(manifest.handoff_id||"")) ||
     !/^[0-9a-f]{64}$/i.test(String(manifest.handoff_sha256||"")))
    return {ok:false,message:"The manifest is missing the handoff ID or source fingerprint. Use the exact values from the CRM instructions."};
  if(expectedHandoff && (manifest.handoff_id!==expectedHandoff.handoff_id ||
      manifest.handoff_sha256!==expectedHandoff.integrity?.sha256))
    return {ok:false,message:"The returned files belong to a different or earlier assessment. Use the latest CRM handoff."};
  if(missingMarkers(manifest))
    return {ok:false,message:"ChatGPT left [REPLACE:] instructions in the manifest. Complete those parts before saving it."};
  const answers=manifest.decision_answers;
  if(!answers || typeof answers!=="object" || Array.isArray(answers))
    return {ok:false,message:"The manifest is missing the decision answers."};
  const missing=DECISION_ANSWER_KEYS.filter(key=>!bounded(answers[key]));
  if(missing.length)return {ok:false,message:"Complete the following assessment answers: "+missing.join(", ").replaceAll("_"," ")+". State when evidence is not available."};
  if(!Array.isArray(manifest.report_sections) ||
     REPORT_SECTIONS.some(name=>!manifest.report_sections.includes(name)))
    return {ok:false,message:"The manifest must include all six required report sections."};
  const scenarios=manifest.scenario_comparison;
  if(!Array.isArray(scenarios)||scenarios.length<2||scenarios.length>6 ||
     !scenarios.some(x=>x?.kind==="no_change"&&bounded(x?.outcome_summary))||
     !scenarios.some(x=>["solar","limited"].includes(x?.kind)&&bounded(x?.label,8,100)&&bounded(x?.outcome_summary)))
    return {ok:false,message:"Provide a no-change comparison and a qualified solar or limited option (two to six scenarios)."};
  const readiness=manifest.proposal_readiness;
  if(!readiness||typeof readiness!=="object"||Array.isArray(readiness)||
     !Array.isArray(readiness.received_evidence)||readiness.received_evidence.length>30||
     !Array.isArray(readiness.requested_evidence)||readiness.requested_evidence.length>4||
     !Array.isArray(readiness.installer_only_checks)||readiness.installer_only_checks.length>10||
     !bounded(readiness.customer_note))
    return {ok:false,message:"Complete proposal readiness: received items, at most four safe requests, installer-only checks and a customer note."};
  for(const x of readiness.requested_evidence){
    if(!bounded(x?.key,8,100)||!bounded(x?.title,8,180)||
       !bounded(x?.why_needed,8,500)||!SAFE_EVIDENCE_METHODS.includes(x?.safe_method))
      return {ok:false,message:"Each requested item needs a key, title, reason and permitted safe method."};
    if([x.title,x.why_needed].some(v=>unsafeAction.test(v)))
      return {ok:false,message:"Remove unsafe customer photo or electrical-work requests. Only an installer may perform those checks."};
  }
  if(readiness.installer_only_checks.some(x=>!bounded(x,8,500)))
    return {ok:false,message:"Installer-only checks must be clear, short explanations."};
  if(unsafeAction.test(readiness.customer_note))
    return {ok:false,message:"The customer note appears to request unsafe roof or electrical work."};
  return {ok:true,message:"Manifest structure looks complete; the CRM will still verify the PDF and handoff before owner review."};
}
const exactReceiptId=value=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export function storedAssessmentReceiptConfirmed(status,body,expectedPdfSha){
 return status===201&&body?.ok===true&&body.customer_contacted===false&&
  exactReceiptId(body.report?.id)&&body.report.status==="owner_review"&&
  /^[a-f0-9]{64}$/.test(String(expectedPdfSha||""))&&body.report.sha256===expectedPdfSha;
}
export function queuedAssessmentReceiptConfirmed(status,body,reportId){
 return status===201&&body?.ok===true&&body.status==="queued"&&body.customer_contacted===false&&
  exactReceiptId(reportId)&&typeof body.request_id==="string"&&
  body.request_id.startsWith("assessment:"+reportId+":")&&/^[a-f0-9]{32}$/.test(body.request_id.slice(("assessment:"+reportId+":").length))&&
  typeof body.not_before==="string"&&Number.isFinite(Date.parse(body.not_before));
}
