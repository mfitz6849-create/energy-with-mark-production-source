// One source directory, not independent grant claims or duplicate research stores.
export const KNOWLEDGE_SOURCES=Object.freeze([
 {id:"aus-business-grants-finder",title:"Australian business grants and programs finder",
  source_url:"https://business.gov.au/grants-and-programs",category:"funding_directory",status:"watch",
  summary:"Official program finder. Industry, state and current application status must be verified for each identified grant.",
  jurisdiction:"Australia",applicability:"Australian businesses"},
 {id:"aus-business-energy-funding",title:"Energy.gov.au — grants and funding",
  source_url:"https://www.energy.gov.au/business/grants-and-funding",category:"funding_directory",status:"watch",
  summary:"Official collection of business energy funding and rebate options. Program eligibility differs across jurisdictions.",
  jurisdiction:"Australia",applicability:"Australian businesses and energy projects"},
 {id:"vic-sports-infrastructure-2026",title:"2026–27 Victorian Local Sports Infrastructure Fund",
  source_url:"https://sport.vic.gov.au/funding/local-sports-infrastructure-fund",category:"grant",status:"closed",
  summary:"Applications closed 28 July 2026. Only eligible Victorian councils and Alpine Resorts Victoria could apply directly; clubs could approach councils as partners. Do not say clubs can apply directly.",
  jurisdiction:"Victoria",applicability:"Council or Alpine Resorts Victoria applicant; clubs may partner"}
]);
export async function seedSharedKnowledge(db,now=new Date()){
 const checked=now.toISOString(),due=new Date(now.getTime()+7*86400000).toISOString();
 let seeded=0;
 for(const s of KNOWLEDGE_SOURCES){
  const result=await db.prepare("INSERT OR IGNORE INTO ewm_knowledge_findings(id,title,category,summary,source_url,source_checked_at,jurisdiction,applicability,status,review_due_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
   .bind(s.id,s.title,s.category,s.summary,s.source_url,checked,s.jurisdiction,s.applicability,s.status,due).run();
  seeded+=Number(result.meta?.changes||0);
 }
 return {catalogue:KNOWLEDGE_SOURCES.length,created:seeded,public_claims_published:0};
}