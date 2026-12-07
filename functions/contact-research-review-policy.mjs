// A public business contact is research evidence, never marketing consent.
// This validator cannot clear a recipient for outreach or make/send an email.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Existing owner-imported research records may have a stable text identifier.
const ORIGINAL_IMPORT_ID=/^intake-research-[0-9a-f]{32}$/i;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const HTTPS=value=>{
 try{const u=new URL(String(value||"").trim());
  if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes(".")||/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname))return null;
  return u.toString();
 }catch{return null;}
};
const trim=(v,max)=>typeof v==="string"&&v.trim().length<=max?v.trim():null;
const melbourneDay=now=>{
 const p=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const parts=Object.fromEntries(p.map(x=>[x.type,x.value]));
 return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
};
export function validateContactResearch(body,now=new Date()){
 if(!body||typeof body!=="object"||Array.isArray(body))return {ok:false,error:"Supply a valid research review."};
 const keys=Object.keys(body);
 if(keys.some(k=>!["prospect_id","contact_email","contact_role","address_source_url","publication_evidence","source_checked_on","reviewed_publication","no_solicitation_notice","understand_not_permission"].includes(k)))
  return {ok:false,error:"Unexpected input. Only source-checked research fields are accepted."};
 const id=String(body.prospect_id||"").trim();
 const email=trim(body.contact_email,254)?.toLowerCase();
 const role=trim(body.contact_role,120);
 const source=HTTPS(body.address_source_url);
 const evidence=trim(body.publication_evidence,400);
 const checked=String(body.source_checked_on||"").trim();
 if(!UUID.test(id)&&!ORIGINAL_IMPORT_ID.test(id))return {ok:false,error:"Choose an exact saved business record."};
 if(!email||!EMAIL.test(email))return {ok:false,error:"Enter a published business email address."};
 if(!role||role.length<3)return {ok:false,error:"Record the real business role or office this address serves."};
 if(!source)return {ok:false,error:"Add the original public HTTPS page displaying this email address."};
 if(!evidence||evidence.length<25)return {ok:false,error:"Describe exactly how the public source identifies the address and its intended business role."};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(checked))return {ok:false,error:"Record when you checked the public address source."};
 const checkedMs=Date.parse(checked+"T00:00:00Z"),today=melbourneDay(now);
 if(!Number.isFinite(checkedMs)||new Date(checkedMs).toISOString().slice(0,10)!==checked||
    checkedMs>today||today-checkedMs>90*86400000)
  return {ok:false,error:"The original address source must have been checked within the last 90 Melbourne days."};
 if(body.reviewed_publication!==true||body.no_solicitation_notice!==false||body.understand_not_permission!==true)
  return {ok:false,error:"Confirm that the original source was reviewed, contains no no-solicitation instruction, and does not establish marketing permission."};
 // The precise evidence text remains private; never log or send an email.
 return {ok:true,value:{id,email,role,source,evidence,checked,contact_basis:"none",send_clearance:false}};
}
