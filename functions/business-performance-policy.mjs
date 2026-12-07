// Pure owner-reported commission aggregation. This is NOT independent bank verification.
const MONEY=/^\d{1,7}(?:\.\d{1,2})?$/;
export function summarizeCommissionRows(rows,maxRecords=1000){
 const blank={available:false,truncated:false,reconciled_versions:null,received_versions:null,
  owner_reported_received_aud:null,owner_reported_expected_aud:null,received_amounts_recorded:null,
  received_amounts_missing:null,expected_amounts_recorded:null,owner_reported_only:true};
 if(!Array.isArray(rows))return blank;
 if(rows.length>maxRecords)return {...blank,truncated:true};
 let received=0,receivedCents=0,receivedAmounts=0,receivedMissing=0,expectedCents=0,expectedAmounts=0;
 const statuses={received:0,expected:0,invoice_issued:0,not_yet_due:0,unknown:0,not_applicable:0};
 for(const row of rows){
  const status=String(row?.commission_status||"unknown");
  if(Object.hasOwn(statuses,status))statuses[status]++;else statuses.unknown++;
  const raw=String(row?.commission_amount_aud??"").trim();
  const cents=MONEY.test(raw)?Math.round(Number(raw)*100):null;
  if(status==="received"){
   received++;
   if(cents!==null&&cents>0){receivedCents+=cents;receivedAmounts++;}
   else receivedMissing++;
  }
  if(["expected","invoice_issued","not_yet_due"].includes(status)&&cents!==null&&cents>0){
   expectedCents+=cents;expectedAmounts++;
  }
 }
 return {available:true,truncated:false,reconciled_versions:rows.length,received_versions:received,
  owner_reported_received_aud:receivedAmounts?receivedCents/100:null,
  owner_reported_expected_aud:expectedAmounts?expectedCents/100:null,
  received_amounts_recorded:receivedAmounts,received_amounts_missing:receivedMissing,
  expected_amounts_recorded:expectedAmounts,by_status:statuses,owner_reported_only:true};
}
