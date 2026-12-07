// Create an owner planning task, never an automatic customer send.
export function nextAssessmentOwnerReviewAt(value) {
  const sent=new Date(value);
  if(!Number.isFinite(sent.getTime()))throw new Error("invalid_assessment_sent_time");
  const fmt=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",weekday:"short",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const local=d=>Object.fromEntries(fmt.formatToParts(d).map(p=>[p.type,p.value]));
  const origin=local(sent),originalDate=origin.year+"-"+origin.month+"-"+origin.day;
  const start=new Date(sent.getTime()+10*60000);
  start.setUTCMinutes(Math.ceil(start.getUTCMinutes()/15)*15,0,0);
  for(let i=0;i<8*24*4;i++){
    const candidate=new Date(start.getTime()+i*15*60000);
    const x=local(candidate),day=x.year+"-"+x.month+"-"+x.day;
    if(day===originalDate||!["Mon","Tue","Wed","Thu","Fri"].includes(x.weekday))continue;
    if(Number(x.hour)===10&&Number(x.minute)===0)return candidate.toISOString();
  }
  throw new Error("assessment_follow_up_planning_window_unavailable");
}
