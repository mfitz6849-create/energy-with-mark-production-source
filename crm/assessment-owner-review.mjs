// Workflow 3.10-3.12. Human-readable summary of the returned manifest.
// It never establishes PDF contents or source truth; owner compares the PDF.
const mainQuestions=[
  ["annual_savings","How much could I save?"],
  ["suitable_system_size","What size might I need?"],
  ["indicative_installed_cost","How much might it cost?"]
];
const supporting=[
  ["current_electricity_position","Current electricity position"],
  ["possible_government_support","Potential government incentives"],
  ["no_change_comparison","What if nothing changes?"],
  ["ten_year_outcome","Ten-year comparison"],
  ["payback","Indicative payback"],
  ["recommendation","Initial recommendation"],
  ["uncertainty","What remains uncertain?"]
];
const qualityConcern=/(?:\bunverified\b|\bunknown\b|\bnot (?:available|verified|checked|calculated)\b|\bdefer\b|\binsufficient\b|\bno (?:source|verified|bill)\b)/i;
function safeText(value,limit=1200){
  return typeof value==="string"?value.trim().slice(0,limit):"";
}
export function makeOwnerAssessmentReviewSummary(manifest){
  if(!manifest||typeof manifest!=="object"||Array.isArray(manifest))
    return {ok:false,reason:"The report manifest is missing."};
  if(manifest.schema!=="ewm-chatgpt-assessment-manifest/v1"||
     !manifest.decision_answers||typeof manifest.decision_answers!=="object"||
     Array.isArray(manifest.decision_answers))
    return {ok:false,reason:"The report's assessment answers cannot be displayed."};
  const a=manifest.decision_answers;
  const primary=mainQuestions.map(([key,label])=>({label,value:safeText(a[key])||"Not provided."}));
  const additional=supporting.map(([key,label])=>({label,value:safeText(a[key])||"Not provided."}));
  const scenarios=(Array.isArray(manifest.scenario_comparison)?manifest.scenario_comparison:[]).slice(0,6)
    .map((s,i)=>({label:safeText(s?.label,100)||"Option "+(i+1),
      kind:["no_change","solar","limited","battery","solar_battery"].includes(s?.kind)?s.kind:"other",
      outcome:safeText(s?.outcome_summary)||"Not provided."}));
  const readiness=manifest.proposal_readiness&&typeof manifest.proposal_readiness==="object"&&!Array.isArray(manifest.proposal_readiness)
    ?manifest.proposal_readiness:{};
  const requests=(Array.isArray(readiness.requested_evidence)?readiness.requested_evidence:[]).slice(0,4)
    .map(item=>({title:safeText(item?.title,180),reason:safeText(item?.why_needed,500),
      method:safeText(item?.safe_method,80)})).filter(x=>x.title);
  const installerChecks=(Array.isArray(readiness.installer_only_checks)?readiness.installer_only_checks:[]).slice(0,10)
    .map(x=>safeText(x,500)).filter(Boolean);
  const assumptions=(Array.isArray(manifest.assumptions)?manifest.assumptions:[]).slice(0,20)
    .map(a=>safeText(a,500)||safeText(a?.description,500)||safeText(a?.text,500)).filter(Boolean);
  const warnings=[];
  if(primary.some(x=>qualityConcern.test(x.value)))
    warnings.push("At least one key answer says the evidence is unverified, incomplete or unknown. Make sure the PDF does not present it as an established saving, price or design.");
  if(manifest.synthetic_test_marker||manifest.artifact_origin==="simulated_internal_fixture_not_ai_return")
    warnings.push("Fictional internal test material — never send this as a customer assessment.");
  if(!assumptions.length)
    warnings.push("No separate assumption list is recorded. Check that the PDF clearly explains what its estimates depend on.");
  if(!scenarios.some(x=>x.kind==="no_change"))
    warnings.push("The report has no visible no-change comparison.");
  return {
    ok:true,
    primary,additional,scenarios,requests,installerChecks,assumptions,
    customerNote:safeText(readiness.customer_note),
    warnings,
    disclaimer:"This summary reads the accompanying manifest, not the PDF itself. Open the actual PDF and check that it matches every claim, has the correct customer and property context, clearly states assumptions and is appropriate to send."
  };
}
