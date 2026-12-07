// Owner-only, optional editable source notes. Never infer bill annualisation,
// electricity savings, sizing, prices or recommendations from customer inputs.
// Reuses the already source-hash-matched, owner-reviewed bill groups.
import {checkedBillSummary} from "./customer-checked-bill.mjs";
const clean=x=>String(x??"").replace(/[\r\n\t<>]/g," ").replace(/\s+/g," ").trim().slice(0,140);
export function checkedSourceNote(brief){
 const docs=Array.isArray(brief?.source_documents)?brief.source_documents:[];
 const {groups}=checkedBillSummary(brief);
 // Multiple original files may have different sites/meters/periods. Do not merge.
 if(docs.length!==1||groups.length!==1||!groups[0].fields.length)return null;
 const g=groups[0];
 const rows=g.fields.slice(0,15).map(f=>clean(f.label)+": "+clean(f.value)).filter(Boolean);
 if(!rows.length)return null;
 return [
  "Original electricity bill checked: "+clean(g.filename)+".",
  "Owner-reviewed individual bill fields: "+rows.join("; ")+".",
  "Only these listed fields have source-review evidence. Check bill completeness, account balances, tariff timing, meter coverage and any other source documents before relying on an annual cost. No savings, system size or final price is confirmed by these bill fields."
 ].join("\n");
}
export function missingCheckNote(brief){
 const qs=Array.isArray(brief?.evidence_quality?.unresolved_questions)?brief.evidence_quality.unresolved_questions:[];
 const cleanQuestions=qs.filter(q=>typeof q==="string"&&q.trim()).slice(0,6).map(q=>clean(q));
 if(!cleanQuestions.length)return null;
 return "Checks still to complete before making a recommendation:\n"+cleanQuestions.map(q=>"- "+q).join("\n")+"\nThese items are not confirmed facts; update this list as the original evidence is reviewed.";
}
export function appendOwnerNote(existing,addition){
 const current=String(existing??"");
 if(typeof addition!=="string"||!addition.trim())return {ok:false,value:current,reason:"No checked source note is available."};
 if(current.includes(addition))return {ok:false,value:current,reason:"This note is already included. Edit the existing text if needed."};
 const result=current.trim()?current.trim()+"\n\n"+addition:addition;
 if(result.length>3600)return {ok:false,value:current,reason:"Your existing notes are long. Keep them as written and add any essential facts by hand."};
 return {ok:true,value:result,reason:"Source information added as editable notes. Review and correct them before preparing any draft."};
}
