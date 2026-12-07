// Owner-facing browser business-day helper (UTC instants remain UTC in storage).
export const BUSINESS_TIME_ZONE="Australia/Melbourne";
export function melbourneDateKey(value=new Date()){
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))throw Error("Invalid business date");
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:BUSINESS_TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(date).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day;
}
