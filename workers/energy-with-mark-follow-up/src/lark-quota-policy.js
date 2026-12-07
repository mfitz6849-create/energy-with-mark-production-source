// Shared Lark quota circuit breaker and low-call mailbox polling cadence.
// Never authorizes sending. Quota probes only retry after a bounded quiet period.
export const LARK_MONTHLY_QUOTA_CODE="mail_99991403";
export const QUOTA_BACKOFF_MS=6*60*60*1000;
export function utcDatabaseDate(value){
 const str=String(value||"").trim();
 if(!str)return NaN;
 const canonical=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(str)?
  str.replace(" ","T")+"Z":str;
 return Date.parse(canonical);
}
export function quotaBackoff(row,now=new Date()){
 if(row?.last_error_code!==LARK_MONTHLY_QUOTA_CODE)return false;
 const when=utcDatabaseDate(row.updated_at);
 return Number.isFinite(when)&&when<=now.getTime()&&now.getTime()-when<QUOTA_BACKOFF_MS;
}
// 30-minute weekday business-hour Inbox/Sent checks; two-hourly off-hours.
// The Worker continues every 15 minutes for non-mail functions.
// This keeps urgent owner email checks more frequent than overnight checks.
export function larkPollDue(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-AU",{
  timeZone:"Australia/Melbourne",weekday:"short",hour:"2-digit",minute:"2-digit",
  hourCycle:"h23"
 }).formatToParts(now).map(x=>[x.type,x.value]));
 const h=Number(p.hour),minute=Number(p.minute);
 const working=!["Sat","Sun"].includes(p.weekday)&&h>=8&&h<18;
 return working?minute%30===0:minute===0&&h%2===0;
}
export async function quotaCheck(db,now=new Date()){
 if(!db?.prepare)throw Error("mail_preflight_unavailable");
 const row=await db.prepare("SELECT last_error_code,updated_at FROM lark_mail_connection WHERE id=1 LIMIT 1").first();
 return {blocked:quotaBackoff(row,now),reason:quotaBackoff(row,now)?"lark_quota_backoff":null};
}
