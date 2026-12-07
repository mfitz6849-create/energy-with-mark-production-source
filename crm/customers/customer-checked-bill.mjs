// Source-linked bill facts: reviewed against one exact still-recorded bill file.
// This cannot turn a short bill into an annual cost or validate a solar model.
const FIELDS=Object.freeze([
 ["retailer","Retailer"],["bill_period","Billing period"],["billed_days","Days billed"],
 ["total_amount_due","Total amount due"],["total_usage_kwh","Electricity used"],
 ["supply_charge","Supply charge"],["usage_rate","General usage rate"],
 ["peak_usage_rate","Peak rate"],["offpeak_usage_rate","Off-peak rate"],
 ["controlled_load_rate","Controlled load rate"],["demand_charge","Demand charge"],
 ["solar_export_kwh","Solar exported"],["solar_generation_kwh","Solar generated"],
 ["feed_in_tariff","Feed-in tariff"],["taxes","Taxes (if recorded)"]
]);
const NAME=new Map(FIELDS);
const SHA=/^[a-f0-9]{64}$/i;
const parseMoney=str=>{
 const s=String(str??"").trim();
 if(!/^(?:AUD\s*|\$\s*)\d{1,8}(?:,\d{3})*(?:\.\d{1,2})?$/.test(s))return null;
 const v=Number(s.replace(/^(AUD\s*|\$\s*)/,"").replace(/,/g,""));
 return Number.isFinite(v)&&v>0&&v<=100000000?v:null;
};
const round=v=>String(Number(v.toFixed(2)));
export function checkedBillSummary(brief){
 const docs=Array.isArray(brief?.source_documents)?brief.source_documents:[];
 const validDocs=docs.filter(d=>d&&typeof d.id==="string"&&typeof d.sha256==="string"&&SHA.test(d.sha256));
 const bySha=new Map(validDocs.map(d=>[d.sha256.toLowerCase(),d]));
 const original=Array.isArray(brief?.verified_bill_facts)?brief.verified_bill_facts:[];
 const bySource=new Map();
 for(const item of original){
  if(!item||typeof item.field!=="string"||!NAME.has(item.field)||typeof item.value!=="string"||item.value.length>120||typeof item.source_sha256!=="string")continue;
  const sha=item.source_sha256.toLowerCase(),doc=bySha.get(sha);
  if(!doc)continue;
  if(!bySource.has(sha))bySource.set(sha,{filename:String(doc.filename||"Reviewed bill").slice(0,100),sha,items:new Map()});
  const group=bySource.get(sha);
  if(!group.items.has(item.field))group.items.set(item.field,item.value.trim());
 }
 const groups=[...bySource.values()].map(g=>({
  filename:g.filename,
  fields:FIELDS.filter(([key])=>g.items.has(key)).map(([key,label])=>({key,label,value:g.items.get(key)})),
  hash:g.sha
 }));
 // Strictly avoid silently merging multiple files/sites. Only an exact year-length bill
 // might be carried forward, and that STILL requires an explicit owner confirmation.
 let candidate=null;
 if(docs.length===1&&validDocs.length===1&&groups.length===1){
  const group=bySource.values().next().value;
  const days=group.items.get("billed_days");
  const amount=parseMoney(group.items.get("total_amount_due"));
  const usage=group.items.get("total_usage_kwh");
  const kwh=usage!==undefined&&/^(?:\d{1,8})(?:\.\d{1,3})?$/.test(usage)&&Number(usage)<=100000000?Number(usage):null;
  if((days==="365"||days==="366")&&amount!==null)
   candidate={annual_bill_aud:round(amount),annual_usage_kwh:kwh!==null?String(kwh):"",days:Number(days),source_hash:group.sha};
 }
 return {
  groups,
  candidate,
  note:!groups.length?"No current source-linked, owner-reviewed bill values were returned. Use the original CRM review workflow.":candidate?"One checked bill covers 365 or 366 days. Confirm it represents this property's complete annual electricity cost before transferring any values. A total amount due may include prior balances or credits.":"Reviewed facts are shown for reference. Do not treat a short bill or several bills as a verified annual total."
 };
}
