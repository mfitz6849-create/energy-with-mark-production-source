export const LIBRARY_STUDIO_PREFIX="/Energy With Mark/Social Media Studio/";
const kinds=new Set(["video","static_artwork"]);
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{4,79}$/;
const hashPattern=/^[0-9a-f]{64}$/i;
function cleanText(s,max){return typeof s==="string"?s.trim().slice(0,max+1):"";}
export function validateStudioLibraryItem(item){
 if(!item||typeof item!=="object"||Array.isArray(item))return {ok:false,error:"Source entry must be an object."};
 const kind=item.kind,source_id=cleanText(item.source_id,80),title=cleanText(item.title,180),
 library_path=cleanText(item.library_path,320),member=cleanText(item.asset_member||"",250),
 source_sha256=cleanText(item.source_sha256||"",64);
 if(!kinds.has(kind)||!idPattern.test(source_id)||title.length<6||title.length>180||/@|\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/.test(title))
  return {ok:false,error:"Choose a valid video or artwork ID and public-safe title."};
 if(!library_path.startsWith(LIBRARY_STUDIO_PREFIX)||library_path.length>320||/\.\.|[\u0000-\u001f<>]/.test(library_path)||!(/\.(mp4|zip|json|png|jpg|jpeg)$/i.test(library_path)))
  return {ok:false,error:"The original file must be in the approved ChatGPT Library studio folder."};
 if(member&&(!/^[A-Za-z0-9][A-Za-z0-9_./-]*\.(?:png|jpg|jpeg|svg)$/i.test(member)||member.includes("..")||member.length>250))
  return {ok:false,error:"The referenced image within the archive is not valid."};
 if(source_sha256&&!hashPattern.test(source_sha256))return {ok:false,error:"A supplied asset hash must be SHA-256."};
 if(kind==="video"&&!/\.mp4$/i.test(library_path))return {ok:false,error:"Choose the original MP4 for a video source."};
 if(kind==="static_artwork"&&!/\.(?:zip|png|jpg|jpeg)$/i.test(library_path))return {ok:false,error:"Choose a stored image or candidate archive."};
 return {ok:true,value:{kind,source_id,title,library_path,asset_member:member,source_sha256:source_sha256.toLowerCase()}};
}
export function heldStudioMetadata(v){
 return {
  objective:"Library-produced "+(v.kind==="video"?"short video":"static artwork")+" candidate for expert and owner review before any public use.",
  audience:"Australian homes and businesses",
  research_json:JSON.stringify([]),
  caveats_json:JSON.stringify([
   "Source: ChatGPT Library "+v.library_path+(v.asset_member?" :: "+v.asset_member:""),
   "Library provenance ID: "+v.source_id+(v.source_sha256?" ; candidate asset SHA-256 "+v.source_sha256:" ; exact file hash still to be verified"),
   "HELD: no transfer of historical approvals; this candidate has no current, dated factual claim verification.",
   "HELD: file is not hosted as an exact, independently checked public asset in this business system.",
   "HELD: brand/rights, customer claims, accessibility, platform layout and any universal-check CTA require fresh independent review.",
   "NO CUSTOMER DATA, NO SCHEDULE, NO PUBLICATION. Revise this held brief with current verified sources to continue."
  ])
 };
}
