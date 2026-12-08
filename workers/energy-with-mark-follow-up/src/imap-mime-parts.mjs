// Deterministic, bounded IMAP BODYSTRUCTURE planner for oversized MIME mail.
// Only enumerated complete text / delivery-status leaf sections may be fetched.
// It never retrieves binary attachments, message/rfc822 bodies, or unknown parts.
const MAX_STRUCTURE_LENGTH=24576,MAX_NODES=300,MAX_DEPTH=7;
const MAX_SELECTED_PARTS=5,MAX_PART_BYTES=32768,MAX_TOTAL_BYTES=80000;
const CHARSET=/^[A-Za-z0-9_-]{1,40}$/;
const ENCODING=/^(?:7BIT|8BIT|BASE64|QUOTED-PRINTABLE)$/i;

function parseList(source){
 let position=0,nodes=0;
 function skip(){while(source[position]===' '||source[position]==='\t')position++;}
 function item(depth){
  if(++nodes>MAX_NODES||depth>MAX_DEPTH)throw Error("imap_structure_too_complex");
  skip();
  if(source[position]==='('){
   position++;const array=[];
   for(;;){
    skip();
    if(position>=source.length)throw Error("imap_structure_incomplete");
    if(source[position]===')'){position++;return array;}
    array.push(item(depth+1));
   }
  }
  if(source[position]==='"'){
   position++;let output='';
   for(;;){
    if(position>=source.length)throw Error("imap_structure_incomplete");
    let ch=source[position++];
    if(ch==='"')return output;
    if(ch==='\\'){
     if(position>=source.length)throw Error("imap_structure_incomplete");
     ch=source[position++];
    }
    if(ch.charCodeAt(0)<32||ch.charCodeAt(0)===127)
     throw Error("imap_structure_invalid_string");
    output+=ch;
   }
  }
  const start=position;
  while(position<source.length&&!/[\s()]/.test(source[position]))position++;
  if(start===position)throw Error("imap_structure_invalid_atom");
  const token=source.slice(start,position);
  if(token.toUpperCase()==='NIL')return null;
  if(/^\d+$/.test(token)){
   const n=Number(token);
   if(!Number.isSafeInteger(n))throw Error("imap_structure_invalid_size");
   return n;
  }
  if(!/^[\w.+-]{1,80}$/.test(token))throw Error("imap_structure_invalid_atom");
  return token;
 }
 if(source.length<20||source.length>MAX_STRUCTURE_LENGTH)throw Error("imap_structure_oversize");
 const value=item(0);skip();
 if(position!==source.length||!Array.isArray(value))throw Error("imap_structure_trailing_data");
 return value;
}
function params(value){
 if(value===null)return new Map();
 if(!Array.isArray(value)||value.length%2!==0||value.length>30)
  throw Error("imap_structure_params_invalid");
 const result=new Map();
 for(let i=0;i<value.length;i+=2){
  if(typeof value[i]!=='string'||typeof value[i+1]!=='string')
   throw Error("imap_structure_params_invalid");
  const key=value[i].toLowerCase();
  if(result.has(key))throw Error("imap_structure_params_duplicate");
  result.set(key,value[i+1]);
 }
 return result;
}
function disposition(value){
 if(value===null||value===undefined)return null;
 if(!Array.isArray(value)||typeof value[0]!=='string')
  throw Error("imap_structure_disposition_invalid");
 return value[0].toLowerCase();
}
export function planSelectedMimeParts(line,uid){
 if(!Number.isSafeInteger(uid)||uid<1)throw Error("imap_structure_uid_invalid");
 if(typeof line!=='string'||line.length>MAX_STRUCTURE_LENGTH+128)
  throw Error("imap_structure_response_invalid");
 // Require exactly one UID-bound response, not a loosely matched textual
 // occurrence that could attribute one message's MIME tree to another UID.
 const first=/^\*\s+\d+\s+FETCH\s+\(UID\s+(\d+)\s+BODYSTRUCTURE\s+(.+)\)$/i.exec(line);
 const last=/^\*\s+\d+\s+FETCH\s+\(BODYSTRUCTURE\s+(.+)\s+UID\s+(\d+)\)$/i.exec(line);
 if((!first&&!last)||Number(first?first[1]:last[2])!==uid)throw Error("imap_structure_uid_mismatch");
 const tree=parseList(first?first[2]:last[1]),parts=[];let leaves=0;
 function walk(node,path,parentSubtype=null,depth=0){
  if(depth>5||!Array.isArray(node)||!node.length)throw Error("imap_structure_invalid");
  if(Array.isArray(node[0])){
   let index=0;
   while(Array.isArray(node[index]))index++;
   if(!index||index>18||typeof node[index]!=='string')
    throw Error("imap_structure_multipart_invalid");
   const subtype=node[index].toLowerCase();
   if(!/^[a-z0-9_-]{1,32}$/.test(subtype))throw Error("imap_structure_multipart_invalid");
   // All MIME branches must be inspected, not just the first text part.
   for(let i=0;i<index;i++)walk(node[i],path?path+"."+(i+1):String(i+1),subtype,depth+1);
   return;
  }
  if(++leaves>24||typeof node[0]!=='string'||typeof node[1]!=='string')
   throw Error("imap_structure_invalid");
  const major=node[0].toLowerCase(),minor=node[1].toLowerCase();
  if(!/^[a-z0-9_-]{1,32}$/.test(major)||!/^[a-z0-9_+.-]{1,40}$/.test(minor))
   throw Error("imap_structure_type_invalid");
  const p=params(node[2]),encoding=String(node[5]||"").toUpperCase(),size=node[6];
  if(!Number.isSafeInteger(size)||size<0)throw Error("imap_structure_invalid_size");
  const isText=major==="text";
  // MESSAGE/RFC822 has envelope and nested BODYSTRUCTURE before disposition.
  const disp=disposition(node[isText?9:major==="message"&&minor==="rfc822"?11:8]);
  const isAttachment=disp==="attachment"||p.has("name")||p.has("filename");
  if(isAttachment){
   // A normal message/rfc822 attachment might contain only the original
   // message; do not treat its headers or quoted opt-outs as a fresh reply.
   return;
  }
  if(major==="message"&&minor==="rfc822")
   throw Error("imap_structure_inline_rfc822_unsupported");
  const isReadable=(isText&&(minor==="plain"||minor==="html"))||
   (major==="message"&&minor==="delivery-status"&&parentSubtype==="report");
  if(!isReadable){
   if(isText||major==="message")throw Error("imap_structure_unknown_visible_part");
   // Media and binaries are not text messages; never request their octets.
   return;
  }
  if(!ENCODING.test(encoding)||size>MAX_PART_BYTES)
   throw Error("imap_structure_text_too_large");
  const charset=p.get("charset")||"utf-8";
  if(!CHARSET.test(charset))throw Error("imap_structure_charset_invalid");
  if(!path||!/^\d+(?:\.\d+){0,5}$/.test(path))
   throw Error("imap_structure_section_invalid");
  parts.push({section:path,type:major+"/"+minor,encoding,charset,size});
  if(parts.length>MAX_SELECTED_PARTS||
     parts.reduce((n,item)=>n+item.size,0)>MAX_TOTAL_BYTES)
   throw Error("imap_structure_text_too_large");
 }
 walk(tree,Array.isArray(tree[0])?"":"1");
 if(!parts.length)throw Error("imap_structure_no_readable_parts");
 return parts;
}
const safeHeader=(value,max=2000)=>{
 const text=String(value||"");
 if(text.length>max||/[\r\n\0-\x1f\x7f]/.test(text))
  throw Error("imap_reconstruction_bad_header");
 return text;
};
export function composeSelectedMime({uid,uidvalidity,headers,parts}){
 if(!Number.isSafeInteger(uid)||uid<1||!/^[1-9]\d{0,15}$/.test(String(uidvalidity)))
  throw Error("imap_reconstruction_uid_invalid");
 if(!Array.isArray(parts)||parts.length<1||parts.length>MAX_SELECTED_PARTS)
  throw Error("imap_reconstruction_parts_invalid");
 const from=safeHeader(headers?.from),subject=safeHeader(headers?.subject||"");
 if(!from||!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(from))
  throw Error("imap_reconstruction_sender_invalid");
 const optional=(name,key)=>headers?.[key]?name+": "+safeHeader(headers[key])+"\r\n":"";
 const boundary="ewm-selected-mime-"+String(uidvalidity)+"-"+uid;
 const out=[
  "From: "+from+"\r\n","Subject: "+subject+"\r\n",
  optional("Message-ID","message-id"),optional("In-Reply-To","in-reply-to"),
  optional("Auto-Submitted","auto-submitted"),
  "X-EWM-Source-UID: "+uidvalidity+":"+uid+"\r\n",
  "MIME-Version: 1.0\r\n",
  'Content-Type: multipart/mixed; boundary="'+boundary+'"\r\n\r\n'
 ];
 let total=0;
 for(const part of parts){
  if(!part||!/^\d+(?:\.\d+){0,5}$/.test(part.section)||
      !/^(?:text\/plain|text\/html|message\/delivery-status)$/.test(part.type)||
      !ENCODING.test(part.encoding)||!CHARSET.test(part.charset)||
      typeof part.body!=="string")
   throw Error("imap_reconstruction_part_invalid");
  total+=new TextEncoder().encode(part.body).length;
  if(total>MAX_TOTAL_BYTES||part.body.startsWith("--"+boundary)||part.body.includes("\n--"+boundary))
   throw Error("imap_reconstruction_part_unsafe");
  out.push("--"+boundary+"\r\n",
   "Content-Type: "+part.type+"; charset="+part.charset+"\r\n",
   "Content-Transfer-Encoding: "+part.encoding+"\r\n\r\n",
   part.body,"\r\n");
 }
 out.push("--"+boundary+"--\r\n");
 const raw=out.join("");
 if(raw.length>126000)throw Error("imap_reconstruction_oversize");
 return raw;
}
