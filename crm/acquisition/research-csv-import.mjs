// CSV preview parser for reviewed Energy With Mark public-business research.
// No network/storage actions. All imported values are revalidated by the owner API.
export const researchCsvHeaders=Object.freeze([
 "organization_name","sector","source_type","source_url","source_checked_at",
 "verified_facts","contact_email","contact_name","contact_role","website_url",
 "state","postcode","hypotheses","contact_basis","contact_evidence",
 "contact_address_source_url","contact_expectation_evidence"
]);
const required=Object.freeze(["organization_name","sector","source_url","source_checked_at","verified_facts"]);
export function parseResearchCsv(value){
 if(typeof value!=="string"||!value.trim())throw Error("Choose a non-empty CSV file.");
 if(value.length>5500000)throw Error("This CSV is too large. Split it into smaller files.");
 const raw=value.replace(/^\uFEFF/,""),matrix=[],line=[];
 let field="",quoted=false,closedQuote=false;
 for(let i=0;i<raw.length;i++){
  const char=raw[i];
  if(quoted){
   if(char==='"'&&raw[i+1]==='"'){field+='"';i++;}
   else if(char==='"')quoted=false,closedQuote=true;
   else field+=char;
  }else if(char==='"'&&field===""&&!closedQuote){quoted=true;}
  else if(char===","){line.push(field);field="";closedQuote=false;}
  else if(char==="\n"||char==="\r"){
   if(char==="\r"&&raw[i+1]==="\n")i++;
   line.push(field);matrix.push(line.splice(0));field="";closedQuote=false;
  }else if(char==='"'||closedQuote&&!/\s/.test(char)){throw Error("The CSV has an invalid quoted field.");}
  else if(!closedQuote||/\s/.test(char))field+=char;
 }
 if(quoted)throw Error("The CSV contains an unclosed quoted field.");
 if(field!==""||line.length){line.push(field);matrix.push(line.splice(0));}
 const header=(matrix.shift()||[]).map(v=>v.trim().toLowerCase());
 if(new Set(header).size!==header.length)throw Error("CSV column headings must be unique.");
 const missing=required.filter(v=>!header.includes(v));
 if(missing.length)throw Error("Missing required columns: "+missing.join(", ")+". Use the research template.");
 const unknown=header.filter(v=>!researchCsvHeaders.includes(v));
 if(unknown.length)throw Error("Unexpected columns: "+unknown.join(", ")+". Use the research template; do not silently discard source fields.");
 const rows=[];
 for(const cells of matrix){
  if(cells.every(v=>!v.trim()))continue;
  if(cells.length!==header.length)throw Error("A CSV row has a different number of columns from the heading.");
  const row=Object.fromEntries(header.map((key,i)=>[key,cells[i].trim()]));
  // Blank contact basis is not evidence of permission.
  if(!row.contact_basis)row.contact_basis="none";
  if(!row.source_type)row.source_type="public_business_source";
  rows.push(row);
  if(rows.length>10000)throw Error("Import at most 10,000 research rows per CSV file.");
 }
 if(!rows.length)throw Error("No research rows were found.");
 return rows;
}
