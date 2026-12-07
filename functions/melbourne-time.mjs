// Energy With Mark business clock. Store instants as UTC ISO 8601;
// use Australia/Melbourne for the owner's calendar days and display.
export const BUSINESS_TIME_ZONE="Australia/Melbourne";
export function melbourneDateKey(value=new Date()){
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))throw Error("Invalid business date");
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:BUSINESS_TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(date).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day;
}
export function formatMelbourneDateTime(value,opts={}){
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))return "Date unavailable";
 return new Intl.DateTimeFormat("en-AU",{
  dateStyle:"medium",timeStyle:"short",...opts,timeZone:BUSINESS_TIME_ZONE
 }).format(date);
}
