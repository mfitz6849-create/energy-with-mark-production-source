// Date boundaries for honest week-to-date and month-to-date comparisons.
// Melbourne-local calendar periods, with previous periods cut at matching elapsed time.
import {melbourneDayBounds} from "./api/crm/today-summary-policy.mjs";
const DAY_MS=86400000;
const localDay=date=>melbourneDayBounds(date).day;
const toParts=day=>day.split("-").map(Number);
const shift=(day,n)=>{
 const [y,m,d]=toParts(day),date=new Date(Date.UTC(y,m-1,d+n));
 return date.toISOString().slice(0,10);
};
const midnight=day=>{
 const [y,m,d]=toParts(day);
 return melbourneDayBounds(new Date(Date.UTC(y,m-1,d,4))).start;
};
const monthFirst=day=>day.slice(0,7)+"-01";
const previousMonth=day=>{
 const [y,m]=toParts(day),d=new Date(Date.UTC(y,m-2,1));
 return d.toISOString().slice(0,7)+"-01";
};
const monthAfter=day=>{
 const [y,m]=toParts(day),d=new Date(Date.UTC(y,m,1));
 return d.toISOString().slice(0,7)+"-01";
};
const utcMonday=day=>{
 const [y,m,d]=toParts(day),date=new Date(Date.UTC(y,m-1,d));
 return shift(day,-(date.getUTCDay()+6)%7);
};
const asUtc=iso=>new Date(iso).getTime();
export function overviewPeriods(now=new Date(),mode="week"){
 if(!["week","month"].includes(mode))throw Error("Unsupported comparison period");
 const day=localDay(now);
 const currentStartDay=mode==="week"?utcMonday(day):monthFirst(day);
 const previousStartDay=mode==="week"?shift(currentStartDay,-7):previousMonth(currentStartDay);
 const currentStart=midnight(currentStartDay),previousStart=midnight(previousStartDay);
 const fullPreviousEnd=mode==="week"?midnight(shift(currentStartDay,0)):midnight(monthAfter(previousStartDay));
 const elapsed=now.getTime()-asUtc(currentStart);
 const previousEnd=new Date(Math.min(asUtc(fullPreviousEnd),asUtc(previousStart)+Math.max(0,elapsed))).toISOString();
 const currentEnd=now.toISOString();
 return {
  mode,timezone:"Australia/Melbourne",observed_at:now.toISOString(),
  current:{start:currentStart,end:currentEnd,start_day:currentStartDay,end_day:day},
  previous:{start:previousStart,end:previousEnd,start_day:previousStartDay,
   end_day:localDay(new Date(Math.max(asUtc(previousStart),asUtc(previousEnd)-1000)))},
  comparison:"Matching elapsed time in the preceding "+(mode==="week"?"week":"month")+
   ". The current period is incomplete until it ends. Dates use Melbourne time."
 };
}
export const safeCount=n=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0?n:
 typeof n==="string"&&/^\d+$/.test(n)&&Number.isSafeInteger(Number(n))?Number(n):null;
export const pair=(row,currentKey,previousKey)=>{
 const a=safeCount(row?.[currentKey]),b=safeCount(row?.[previousKey]);
 return {current:a,previous:b};
};
