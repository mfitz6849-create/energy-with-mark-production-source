// Align canonical national ledger against separately checked source evidence.
import {melbourneDateKey} from "../shared/melbourne-time.mjs";
// Do not transfer email, contact details, consent status or campaign authority.
function parseRows(source,needed){
 if(typeof source!=="string"||!source.trim()||source.length>6500000)throw Error("Choose a non-empty CSV under 6.5 MB.");
 const data=[],src=source.replace(/^\uFEFF/,"");let row=[],field="",quoted=false,closed=false;
 for(let i=0;i<src.length;i++){
  const c=src[i];
  if(quoted){if(c==='"'&&src[i+1]==='"'){field+='"';i++;}else if(c==='"'){quoted=false;closed=true;}else field+=c;}
  else if(c==='"'&&field===""&&!closed)quoted=true;
  else if(c===","){row.push(field);field="";closed=false;}
  else if(c==="\n"||c==="\r"){if(c==="\r"&&src[i+1]==="\n")i++;row.push(field);data.push(row);row=[];field="";closed=false;}
  else if(c==='"'||closed&&!/\s/.test(c))throw Error("Malformed quoted research CSV field.");
  else field+=c;
 }
 if(quoted)throw Error("Research CSV has unclosed quotation marks.");
 if(field!==""||row.length){row.push(field);data.push(row);}
 const head=(data.shift()||[]).map(x=>x.trim());
 if(head.length!==new Set(head).size)throw Error("Duplicate CSV headings.");
 const missing=needed.filter(x=>!head.includes(x));if(missing.length)throw Error("Missing research columns: "+missing.join(", "));
 if(data.length>12000)throw Error("Split this ledger into smaller research files.");
 return data.filter(c=>c.some(x=>x.trim())).map(c=>{
  if(c.length!==head.length)throw Error("Research CSV has a row with the wrong number of columns.");
  return Object.fromEntries(head.map((h,i)=>[h,c[i].trim()]));
 });
}
const norm=s=>String(s||"").trim().toLowerCase().replace(/\s+/g," ");
const redactContacts=s=>String(s||"").replace(/\S*@\S*/gi,"[contact withheld]");
function url(s){try{const u=new URL(String(s||""));if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes(".")||/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u.hostname))return null;return u.toString();}catch{return null;}}
function recent(s,now){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const when=Date.parse(s+"T00:00:00Z"),today=Date.parse(melbourneDateKey(now)+"T00:00:00Z");
 return Number.isFinite(when)&&new Date(when).toISOString().slice(0,10)===s&&when<=today&&today-when<=90*86400000;
}
export function reconcileNationalResearch(masterCsv,evidenceCsv,now=new Date()){
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("Invalid review time.");
 const master=parseRows(masterCsv,["Unified ID","Organisation","Country","State / Territory","Reason to Offer Assessment (hypothesis)","Potential Overlap"]);
 const evidence=parseRows(evidenceCsv,["Checked date","Unified ID / watch key","Organisation","Evidence type","Original URL","Claim supported / caveat","Source authority","Marketing clearance"]);
 const byKey=new Map();
 for(const e of evidence){if(!e["Unified ID / watch key"]||!norm(e.Organisation))continue;
  const k=e["Unified ID / watch key"]+"|"+norm(e.Organisation),a=byKey.get(k)||[];a.push(e);byKey.set(k,a);
 }
 const seen=new Set(),rows=[],issues=[],reasons={no_match:0,overlap:0,undated:0,no_fact:0,duplicate:0,out_of_scope:0};
 const states=new Set(["ACT","NSW","NT","QLD","SA","TAS","VIC","WA"]);
 for(const m of master){
  const key=m["Unified ID"],name=m.Organisation;
  const hold=(reason,message)=>{reasons[reason]++;if(issues.length<150)issues.push({reference:key||"unknown",reason:message});};
  if(!key||!name||name.length<2||name.length>160||norm(m.Country)!=="australia"){hold("out_of_scope","Missing entity fields, invalid name or non-Australian record.");continue;}
  if(seen.has(key)){hold("duplicate","Duplicate research ID; requires entity review.");continue;}seen.add(key);
  if(m["Potential Overlap"]&&!/^(none|no|n\/a|-|not flagged)$/i.test(m["Potential Overlap"])){hold("overlap","Potential alias/overlap remains unresolved.");continue;}
  const matched=byKey.get(key+"|"+norm(name))||[];
  if(!matched.length){hold("no_match","No independent evidence with this exact ID and organisation name.");continue;}
  const dated=matched.filter(e=>recent(e["Checked date"],now)&&url(e["Original URL"]));
  if(!dated.length){hold("undated","No current checked date and usable HTTPS source.");continue;}
  const e=dated.find(v=>v["Source authority"].trim()&&v["Claim supported / caveat"].length>=12&&v["Claim supported / caveat"].length<=1100&&!/^(not verified|unverified)$/i.test(v["Evidence type"]));
  if(!e){hold("no_fact","No attributed factual source claim.");continue;}
  const state=String(m["State / Territory"]||"").toUpperCase();
  rows.push({organization_name:name,sector:"business",source_type:"public_business_source",source_url:url(e["Original URL"]),
   source_checked_at:e["Checked date"],verified_facts:("Research ID "+key+" — "+redactContacts(e["Claim supported / caveat"])).slice(0,1200),
   hypotheses:redactContacts(m["Reason to Offer Assessment (hypothesis)"]).slice(0,1200),state:states.has(state)?state:"",
   contact_name:"",contact_email:"",contact_role:"",contact_basis:"none",contact_evidence:"",
   contact_address_source_url:"",contact_expectation_evidence:""});
 }
 return {rows,issues,summary:{master_rows:master.length,evidence_rows:evidence.length,matched:rows.length,held:master.length-rows.length,reasons,email_contacts:0,lawfully_cleared:0}};
}
