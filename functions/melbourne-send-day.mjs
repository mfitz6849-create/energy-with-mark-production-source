// Current Melbourne calendar-day midnight as UTC. Melbourne days may be 23 or 25 hours.
const FORMAT=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",
 year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",
 second:"2-digit",hourCycle:"h23"});
const fields=value=>Object.fromEntries(FORMAT.formatToParts(value).map(x=>[x.type,x.value]));
export function melbourneDayStartUtc(now=new Date()){
 const instant=now instanceof Date?now:new Date(now);
 if(!Number.isFinite(instant.getTime()))throw new RangeError("Invalid date");
 const local=fields(instant),y=Number(local.year),m=Number(local.month),d=Number(local.day);
 const target=Date.UTC(y,m-1,d);
 let guess=target-10*3600000;
 for(let i=0;i<4;i++){
  const seen=fields(new Date(guess));
  const observed=Date.UTC(Number(seen.year),Number(seen.month)-1,Number(seen.day),
   Number(seen.hour),Number(seen.minute),Number(seen.second));
  const delta=target-observed;
  if(!delta)break;
  guess+=delta;
 }
 const check=fields(new Date(guess));
 if(Number(check.year)!==y||Number(check.month)!==m||Number(check.day)!==d||
    Number(check.hour)!==0||Number(check.minute)!==0||Number(check.second)!==0)
    throw new RangeError("Could not resolve Melbourne midnight");
 return new Date(guess).toISOString();
}
