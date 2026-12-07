// Client-side convenience: select the TWO finished files together.
// This does not certify any evidence or permit customer delivery.
// The protected POST remains the only authority for report integrity.
const PDF=/\.pdf$/i,JSON_FILE=/\.json$/i;
export function selectAssessmentReturnPair(files){
 const items=Array.from(files||[]);
 if(items.length!==2)return {ok:false,reason:"Select the finished PDF and its matching JSON evidence file together (two files)."};
 const pdf=items.filter(x=>x&&typeof x.name==="string"&&PDF.test(x.name)&&x.type==="application/pdf");
 const manifest=items.filter(x=>x&&typeof x.name==="string"&&JSON_FILE.test(x.name)&&
  ["application/json","text/json",""].includes(x.type));
 if(pdf.length!==1||manifest.length!==1)
  return {ok:false,reason:"Choose one assessment PDF and one matching .json evidence file."};
 if(!Number.isFinite(pdf[0].size)||pdf[0].size<6||pdf[0].size>700000)
  return {ok:false,reason:"The PDF is empty or exceeds the 700 KB email attachment limit."};
 if(!Number.isFinite(manifest[0].size)||manifest[0].size<10||manifest[0].size>40000)
  return {ok:false,reason:"The JSON evidence file is empty or exceeds the safe file limit."};
 return {ok:true,pdf:pdf[0],manifest:manifest[0]};
}
