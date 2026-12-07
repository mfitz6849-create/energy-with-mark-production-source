// 3.6–3.9: validated owner observations tied to the exact, still-stored bill.
// Candidate extraction is never automatically accepted as verified evidence.
export const OWNER_BILL_FIELDS = Object.freeze({
  retailer:"Electricity retailer",
  bill_period:"Billing period exactly as shown",
  billed_days:"Number of billed days",
  total_usage_kwh:"Total billed usage (kWh)",
  supply_charge:"Supply charge with units (e.g. $1.05/day)",
  usage_rate:"General energy rate with units (e.g. 32c/kWh)",
  peak_usage_rate:"Peak energy rate with units",
  offpeak_usage_rate:"Off-peak energy rate with units",
  controlled_load_rate:"Controlled-load rate with units",
  solar_export_kwh:"Solar exports (kWh)",
  solar_generation_kwh:"Solar generation shown (kWh)",
  feed_in_tariff:"Feed-in rate with units",
  total_amount_due:"Bill amount including dollar units",
  demand_charge:"Demand charge exactly as stated, with units",
  taxes:"GST/taxes including dollar units",
});
const kwh = new Set(["total_usage_kwh","solar_export_kwh","solar_generation_kwh"]);
const rates = new Set(["supply_charge","usage_rate","peak_usage_rate","offpeak_usage_rate","controlled_load_rate","feed_in_tariff","demand_charge"]);
const amounts = new Set(["total_amount_due","taxes"]);
const validValue = (key,value) => {
  if(typeof value!=="string" || !value.trim() || value.length>120) return false;
  const v=value.trim();
  // Never propagate contact details, NMI, card or account identifiers into the ChatGPT handoff.
  if(/@|(?:\d[\s-]*){11,}/.test(v) || /https?:\/\//i.test(v) || /[<>]/.test(v)) return false;
  if(key==="retailer") return v.length>=2 && v.length<=80 && /[A-Za-z]/.test(v);
  if(key==="bill_period") return v.length>=5 && v.length<=90;
  if(key==="billed_days") return /^\d{1,3}$/.test(v) && Number(v)>=1 && Number(v)<=366;
  if(kwh.has(key)) return /^(?:\d{1,8})(?:\.\d{1,3})?$/.test(v) && Number(v)>=0 && Number(v)<=20000000;
  if(rates.has(key)) return /^(?=.{3,100}$)[\d.,$ A-Za-z/%()-]+$/.test(v) &&
    /(?:\$|AUD|cents?|\/|per\s+(?:day|kwh|kw))/i.test(v) && /\d/.test(v);
  if(amounts.has(key)) return /^(?:AUD\s*|\$\s*)\d{1,8}(?:,\d{3})*(?:\.\d{1,2})?$/.test(v);
  return false;
};
export function normalizeOwnerBillReview(raw) {
  if(!raw || typeof raw!=="object" || Array.isArray(raw)) return {ok:false,error:"invalid_review"};
  if(raw.confirmed!==true) return {ok:false,error:"owner_review_not_confirmed"};
  const note=typeof raw.review_note==="string"?raw.review_note.trim():"";
  if(note.length<12 || note.length>500 || /[<>]/.test(note)) return {ok:false,error:"review_note_required"};
  const data=raw.facts;
  if(!data || typeof data!=="object" || Array.isArray(data)) return {ok:false,error:"facts_required"};
  const output=[];
  for(const [field,value] of Object.entries(data)){
    if(!(field in OWNER_BILL_FIELDS)) return {ok:false,error:"unsupported_field"};
    if(value===null||value===undefined||String(value).trim()==="") continue;
    if(!validValue(field,value))return {ok:false,error:"invalid_"+field};
    output.push({field,value:value.trim(),label:OWNER_BILL_FIELDS[field]});
  }
  if(!output.length) return {ok:false,error:"at_least_one_fact_required"};
  return {ok:true,facts:output,review_note:note};
}
export function selectCurrentOwnerBillFacts(events,documents) {
  const active=new Map((Array.isArray(documents)?documents:[])
    .filter(x=>x && typeof x.id==="string" && /^[a-f0-9]{64}$/i.test(x.sha256||""))
    .map(x=>[x.id,x.sha256.toLowerCase()]));
  const selected=new Map();
  const ordered=(Array.isArray(events)?events:[])
    .filter(e=>e?.event_type==="owner_bill_source_facts_reviewed")
    .slice().sort((a,b)=>String(b.occurred_at||"").localeCompare(String(a.occurred_at||"")));
  for(const event of ordered){
    let data;
    try{data=JSON.parse(event.details_json||"null")}catch{continue}
    if(!data||typeof data.source_document_id!=="string"||selected.has(data.source_document_id)) continue;
    const hash=active.get(data.source_document_id);
    if(!hash || hash!==String(data.source_sha256||"").toLowerCase())continue;
    const checked=normalizeOwnerBillReview({confirmed:true,review_note:data.review_note,facts:Object.fromEntries(
      (Array.isArray(data.facts)?data.facts:[])
        .filter(x=>x&&typeof x.field==="string")
        .map(x=>[x.field,x.value])
    )});
    if(!checked.ok)continue;
    selected.set(data.source_document_id,{
      source_sha256:hash,reviewed_at:event.occurred_at,
      status:"owner_compared_to_original_not_independently_audited",
      facts:checked.facts.map(x=>({field:x.field,value:x.value,label:x.label,source_sha256:hash}))
    });
    if(selected.size>=10)break;
  }
  const sources=[...selected.values()];
  return {
    status:sources.length?"owner_reviewed_bill_fields":"no_current_owner_reviewed_bill_fields",
    confidence:sources.length?"owner_compared_to_original_not_independently_audited":null,
    reviewed_source_count:sources.length,
    facts:sources.flatMap(x=>x.facts).slice(0,50),
    source_sha256s:sources.map(x=>x.source_sha256),
    note:sources.length
      ?"Only explicitly owner-reviewed fields, each tied to a still-stored source-file hash. Review is not independent energy modelling, and unlisted fields remain unknown."
      :"No source-bound owner-reviewed bill values are available. Do not claim the bill has been analysed."
  };
}
