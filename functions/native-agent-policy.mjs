export const GAME_ON = Object.freeze({
 id:"federal-game-on-round2",
 title:"Game On: Teaming Up for Climate Action — Round 2",
 category:"grant",
 source_url:"https://www.dcceew.gov.au/energy/programs/sports-clubs-energy-climate-upgrades",
 summary:"Round 1 closed 13 July 2026. Round 2 expected early 2027. Applications are not currently open. Verify final rules before making offers.",
 jurisdiction:"Australia",applicability:"Community sports clubs, subject to official rules",
 status:"upcoming",source_checked_at:"2026-11-02T00:00:00+11:00",review_due_at:"2026-11-03T00:00:00+11:00"
});
export function agentSlot(agent,now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",weekday:"short",hour12:false}).formatToParts(now).map(x=>[x.type,x.value]));
 const day=p.year+"-"+p.month+"-"+p.day;
 // The sector rollup was scanning ~460k D1 rows per run before migration 0028.
 // Research source discovery remains hourly in ChatGPT; this heavy native CRM
 // summary needs just one daily refresh, after D1's 11:00 Melbourne reset.
 if(agent==="prospect_intelligence")return Number(p.hour)===11?day+"-daily-11":null;
 if(agent==="business_manager"&&(p.weekday==="Sat"||p.weekday==="Sun"||Number(p.hour)<8||(Number(p.hour)===8&&Number(p.minute)<30)||Number(p.hour)>16||(Number(p.hour)===16&&Number(p.minute)>30)))return null;
 if(agent==="website_search"){
  const hour=Number(p.hour)%24;
  return hour>=7&&hour<=19?day+"-"+String(hour).padStart(2,"0"):null;
 }
 return day;
}
export function opportunityCandidates({clubs=0,workshops=0,industrial=0}={}){
 return [{key:"clubs-game-on",title:"Sporting clubs — future Game On grant",count:clubs},
 {key:"mechanical-workshops",title:"Mechanical workshops — energy costs",count:workshops},
 {key:"manufacturing",title:"Manufacturing — free energy review",count:industrial}]
 .map(x=>({...x,needs_first_batch:true,approved:false}));
}