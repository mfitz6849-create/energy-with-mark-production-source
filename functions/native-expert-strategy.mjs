// Transparent prioritisation of real research opportunity, not a prediction of savings.
export function rankEwmOpportunity(rows=[]){
 const scored=rows.map(x=>{
  const prospects=Math.max(0,Number(x.prospects||0));
  const emails=Math.max(0,Number(x.emails||0));
  const consent=Math.max(0,Number(x.consent_supported||0));
  const replies=Math.max(0,Number(x.replies||0));
  // Protect against padding: distinguish research names, emails, permission and engagement.
  const score=Math.min(prospects,30)+Math.min(emails,30)*2+Math.min(consent,30)*4+Math.min(replies,20)*10;
  return {sector:String(x.sector||"unknown"),score,prospects,emails,consent_supported:consent,replies,
   rationale:"Ranked from distinct CRM source records, published emails, substantiated contact bases and observed replies. Score is for research prioritisation, not a sales forecast.",
   stage:consent?"expand_evidence_supported_contacts":emails?"verify_contact_consent":"discover_published_business_contacts"};
 });
 scored.sort((a,b)=>b.score-a.score||b.consent_supported-a.consent_supported||b.emails-a.emails||a.sector.localeCompare(b.sector));
 return {selected:scored[0]||null,ranked:scored};
}