// Parse ChatGPT Library video manifests and original Batch 06 / carousel
// candidate ledgers. These are SOURCE references, not posting manifests.
const STUDIO="/Energy With Mark/Social Media Studio/";
export function parseCsvRows(input){
 if(typeof input!=="string"||input.length>1048576)throw Error("A CSV source must be under 1 MB.");
 const data=[],str=input.replace(/^\uFEFF/,"");let quoted=false,closed=false,field="",row=[];
 for(let i=0;i<str.length;i++){
  const c=str[i];
  if(quoted){if(c==='"'&&str[i+1]==='"'){field+='"';i++;}else if(c==='"'){quoted=false;closed=true;}else field+=c;}
  else if(c==='"'&&field===""&&!closed)quoted=true;
  else if(c===","){row.push(field);field="";closed=false;}
  else if(c==="\n"||c==="\r"){
   if(c==="\r"&&str[i+1]==="\n")i++;
   row.push(field);data.push(row);row=[];field="";closed=false;
  }else if(c==='"'||closed&&!/\s/.test(c))throw Error("Malformed CSV quotation; source held.");
  else field+=c;
 }
 if(quoted)throw Error("Unclosed CSV quotation; source held.");
 if(field!==""||row.length){row.push(field);data.push(row);}
 const header=(data.shift()||[]).map(x=>x.trim());
 if(!header.length||new Set(header).size!==header.length)throw Error("Missing or duplicated CSV headings.");
 return data.filter(c=>c.some(x=>x.trim())).map(c=>{
  if(c.length!==header.length)throw Error("Mismatched CSV field count. Correct the original CSV.");
  return Object.fromEntries(header.map((h,i)=>[h,c[i].trim()]));
 });
}
function video(row){
 return {kind:"video",source_id:row.video_id,title:row.title,
  library_path:row.video_library_path||STUDIO+row.video_file,asset_member:"",source_sha256:row.video_sha256||""};
}
function artwork(row,format){
 if(format==="batch06")return {
  kind:"static_artwork",source_id:row.campaign+"-"+row.platform,
  title:row.campaign+" "+row.platform.replace(/_/g," ").toLowerCase()+" revised candidate",
  library_path:STUDIO+"EWM_Social_Batch06_Final_Owner_Review_Dossier_V64_2026-10-30.zip",
  asset_member:row.current_candidate_file,source_sha256:row.candidate_sha256||""};
 return {kind:"static_artwork",source_id:row.carousel_id+"-S"+String(row.slide||"").padStart(2,"0"),
  title:row.carousel_id+" educational carousel slide "+row.slide+" revised candidate",
  library_path:STUDIO+"EWM_Social_Batch02_20_Revised_Carousel_Candidates_V66_2026-10-30.zip",
  asset_member:row.png_filename,source_sha256:row.png_sha256||""};
}
export function parseStudioManifest(input,filename=""){
 if(typeof input!=="string"||input.length>1048576)throw Error("Source file is larger than 1 MB.");
 let items;
 if(/\.json$/i.test(filename)){
  let obj;try{obj=JSON.parse(input);}catch{throw Error("Invalid video manifest JSON.");}
  if(obj?.schema==="ewm-studio-intake-v1"&&Array.isArray(obj.items))items=obj.items;
  else if(obj?.video_id&&obj?.video_library_path)items=[video(obj)];
  else throw Error("Unsupported JSON manifest. Select an actual video import manifest or v1 source-intake document.");
 }else if(/\.csv$/i.test(filename)){
  const rows=parseCsvRows(input);
  if(!rows.length)throw Error("This CSV contains no source entries.");
  const first=rows[0];
  if("video_id" in first&&"video_library_path" in first)items=rows.map(video);
  else if("campaign" in first&&"current_candidate_file" in first)items=rows.map(x=>artwork(x,"batch06"));
  else if("carousel_id" in first&&"png_filename" in first)items=rows.map(x=>artwork(x,"carousel"));
  else throw Error("Unknown manifest columns. Use the video / V64 artwork / V66 carousel files.");
 }else throw Error("Select a JSON or CSV import manifest.");
 if(!Array.isArray(items)||!items.length||items.length>200)throw Error("Import 1–200 manifest references at once.");
 const seen=new Set();
 return items.map((item,i)=>{
  if(!item||typeof item!=="object"||Array.isArray(item))throw Error("Invalid source record "+(i+1));
  const clean={kind:item.kind,source_id:String(item.source_id||""),title:String(item.title||""),
   library_path:String(item.library_path||""),asset_member:String(item.asset_member||""),source_sha256:String(item.source_sha256||"")};
  if(!["video","static_artwork"].includes(clean.kind)||!clean.source_id||!clean.title||
     !clean.library_path.startsWith(STUDIO)||clean.library_path.includes("..")||
     clean.title.length<6||clean.title.length>180||clean.source_id.length>80||
     (clean.source_sha256&&!/^[0-9a-f]{64}$/i.test(clean.source_sha256)))
   throw Error("Source record "+(i+1)+" is incomplete or outside the verified Studio folder.");
  const key=[clean.kind,clean.source_id,clean.library_path,clean.asset_member,clean.source_sha256].join("|");
  if(seen.has(key))throw Error("Repeated source entry "+clean.source_id+" in this manifest.");
  seen.add(key);
  return clean;
 });
}
