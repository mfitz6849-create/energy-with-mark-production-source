// Safe, read-only summary of the existing owner-protected assessment evidence brief.
// Values are customer statements until the source bill has been independently reviewed.
// No savings, system size, bill annualisation, pricing or payback is calculated here.
const labels=Object.freeze([
 ["property_type","Property type"],["postcode","Postcode"],["bill_total","Electricity bill amount"],
 ["bill_days","Days covered by the bill"],["kwh_period","Electricity used (kWh)"],
 ["tariff_type","Tariff type"],["usage_timing","Typical usage time"],["existing_solar","Existing solar"],
 ["battery_interest","Battery interest"],["future_loads","Expected new loads"]
]);
const clean=value=>{
 if(typeof value==="string")return value.trim().slice(0,180);
 if(typeof value==="number"&&Number.isFinite(value))return String(value);
 return "";
};
const money=value=>{
 const n=Number(value);
 return Number.isFinite(n)&&n>=0&&n<=100000&&value!==""&&value!==null?
   new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",maximumFractionDigits:2}).format(n):"";
};
const unit=(key,value)=>{
 if(key==="bill_total")return money(value);
 if(key==="kwh_period"){const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=100000000?clean(value)+" kWh":"";}
 if(key==="bill_days"){const n=Number(value);return Number.isInteger(n)&&n>0&&n<=366?String(n)+" days":"";}
 return clean(value);
};
export function energyReviewFromBrief(brief){
 if(!brief||brief.schema!=="ewm-assessment-evidence-brief/v1")throw Error("The original customer evidence could not be verified.");
 const source=brief.calculator_and_tariff_inputs;
 const inputs=source?.available_in_this_record===true && source.snapshot?.inputs && typeof source.snapshot.inputs==="object" && !Array.isArray(source.snapshot.inputs)?source.snapshot.inputs:null;
 const fields=inputs?labels.map(([key,label])=>({label,value:unit(key,inputs[key])})).filter(item=>Boolean(item.value)):[];
 const documentCount=Array.isArray(brief.source_documents)?brief.source_documents.length:0;
 const checkedCount=Number.isSafeInteger(brief.bill_review?.reviewed_source_count)&&brief.bill_review.reviewed_source_count>=0?brief.bill_review.reviewed_source_count:0;
 const questions=Array.isArray(brief.evidence_quality?.unresolved_questions)?
   brief.evidence_quality.unresolved_questions.filter(x=>typeof x==="string"&&x.trim()).slice(0,6).map(x=>x.trim().slice(0,350)):[];
 if(!questions.length)questions.push("Check all original electricity bill pages, tariffs, meter details and operating patterns before recommending a system.");
 return {
  summary:fields.length?"Saved customer answers are available for review — none is automatically bill-verified.":"No structured calculator answers were linked to this enquiry. Continue with the original source bill and customer discussion.",
  evidence:documentCount+" source document(s) recorded; "+checkedCount+" source document(s) with selected fields checked by the owner.",
  caution:checkedCount?"Some individual bill fields have owner-review evidence. This does not verify the whole bill, solar savings, system design or price.":"No owner-checked source bill fields have been confirmed here. Do not describe customer-entered data as verified.",
  inputs:fields.length?fields:[{label:"Calculator answers",value:"No submitted calculator figures on this customer record"}],
  questions
 };
}
