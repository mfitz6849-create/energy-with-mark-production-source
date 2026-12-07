// Energy With Mark — approved plain-text signature, applied once by owned mail transports.
// Lark desktop/Android composer settings are independent and require owner-side verification.
export const APPROVED_EMAIL_SIGNATURE = [
 "Mark Fitzpatrick",
 "Renewable Energy Specialist",
 "Energy With Mark",
 "Solar • Batteries • Energy Advice",
 "0434 151 237",
 "mark@energywithmark.com.au",
 "energywithmark.com.au"
].join("\n");
const completeSignature=text=>
 text.includes("Mark Fitzpatrick")&&text.includes("Renewable Energy Specialist")&&
 text.includes("0434 151 237")&&text.includes("mark@energywithmark.com.au")&&
 text.includes("energywithmark.com.au");
export function withApprovedEmailSignature(value){
 if(typeof value!=="string")return "";
 let s=value.replace(/\r\n?/g,"\n").trim();
 if(!s)return "";
 if(completeSignature(s))return s;
 // Remove only the known short trailing sign-off; never alter service or unsubscribe text.
 s=s.replace(/\n{2,}(?:Kind regards|Regards|Cheers),?\s*\nMark(?: Fitzpatrick)?\s*\nEnergy With Mark\s*$/i,"");
 s=s.replace(/\n{2,}(?:Kind regards|Regards|Cheers),?\s*\nMark(?: Fitzpatrick)?\s*$/i,"");
 return s.trimEnd()+"\n\nKind regards,\n\n"+APPROVED_EMAIL_SIGNATURE;
}
