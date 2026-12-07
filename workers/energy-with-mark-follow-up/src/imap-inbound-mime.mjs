import {identifyLarkBounce} from "./acquisition-bounce.js";
// Bounded RFC 5322/MIME parser for inbound message classification.
 // It strips active HTML and never retrieves attachments or remote content.
 const enc=new TextEncoder();
 const email=/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig;
 const clean=x=>String(x||"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g," ").trim();
 function decodeBytes(bytes,charset="utf-8"){
  try{return new TextDecoder(charset,{fatal:false}).decode(bytes);}
  catch{throw Error("imap_unsupported_charset");}
 }
 function latinBytes(input){
  return Uint8Array.from(input,x=>x.charCodeAt(0));
 }
 function decodeWord(value){
  return clean(value).replace(/=\?([A-Za-z0-9_-]+)\?([bqBQ])\?([^?]+)\?=/g,(_match,charset,kind,data)=>{
   try{
    if(kind.toLowerCase()==="b")return decodeBytes(latinBytes(atob(data)),charset);
    const bytes=latinBytes(data.replace(/_/g," ").replace(/=([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16))));
    return decodeBytes(bytes,charset);
   }catch{return "";}
  });
 }
 function headerBlock(raw){
  const match=/\r?\n\r?\n/.exec(raw);
  if(!match||match.index>32768)throw Error("imap_headers_unreadable");
  const lines=raw.slice(0,match.index).replace(/\r/g,"").split("\n");
  const headers={};let current=null;
  for(const line of lines){
   if(/^[ \t]/.test(line)){
    if(!current)throw Error("imap_bad_header_fold");
    headers[current]+=" "+line.trim();continue;
   }
   const pair=/^([A-Za-z0-9-]{1,70}):[ \t]*(.*)$/.exec(line);
   if(!pair)throw Error("imap_bad_header");
   current=pair[1].toLowerCase();
   if(headers[current]!==undefined&&["from","message-id","content-type"].includes(current))
    throw Error("imap_duplicate_identity_header");
   headers[current]=(headers[current]||"")+pair[2].slice(0,4096);
  }
  return {headers,body:raw.slice(match.index+match[0].length)};
 }
 function bodyTransfer(body,headers){
  const transfer=String(headers["content-transfer-encoding"]||"").toLowerCase().trim();
  const type=String(headers["content-type"]||"text/plain; charset=utf-8");
  const charset=/charset\s*=\s*"?([A-Za-z0-9_-]+)/i.exec(type)?.[1]||"utf-8";
  if(!transfer||transfer==="7bit"||transfer==="8bit"||transfer==="binary")return body;
  if(transfer==="base64"){
   const trimmed=body.replace(/\s+/g,"");
   if(!/^[A-Za-z0-9+/]*={0,2}$/.test(trimmed)||trimmed.length>176000)
    throw Error("imap_invalid_base64");
   return decodeBytes(latinBytes(atob(trimmed)),charset);
  }
  if(transfer==="quoted-printable"){
   const folded=body.replace(/=\r?\n/g,"");
   const decoded=folded.replace(/=([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
   return decodeBytes(latinBytes(decoded),charset);
  }
  throw Error("imap_unsupported_transfer_encoding");
 }
 function textParts(raw,depth=0){
  if(depth>3||raw.length>132000)throw Error("imap_mime_oversize");
  const {headers,body}=headerBlock(raw);
  const disposition=String(headers["content-disposition"]||"").toLowerCase();
  const isAttachment=/\battachment\b/.test(disposition);
  const type=String(headers["content-type"]||"text/plain").toLowerCase();
  // Delivery-status parts and attached original RFC 5322 headers carry the
  // precise bounce evidence. Never import an attached message BODY or files.
  if(/^message\/(?:rfc822|delivery-status)\b|^text\/rfc822-headers\b/.test(type)){
   const value=bodyTransfer(body,headers).replace(/\r/g,"").slice(0,16000);
   if(type.startsWith("message/delivery-status")){
    if(!/(?:^|\n)(?:Final-Recipient|Diagnostic-Code|Status):/i.test(value))return [];
    return [{plain:false,dsn:true,text:value.slice(0,10000)}];
   }
   const originalHeaders=value.split(/\n\n/,1)[0].slice(0,8192);
   const match=/(?:^|\n)Message-ID:\s*(<ewm\.[0-9a-f]{32}@energywithmark\.com\.au>)/i.exec(originalHeaders);
   return match?[{plain:false,dsn:true,text:"Original-Message-ID: "+match[1]}]:[];
  }
  if(isAttachment)return [];
  if(type.startsWith("multipart/")){
   const boundary=/boundary\s*=\s*(?:"([^"]{1,100})"|([A-Za-z0-9'()+_,.\/:=?-]{1,100}))/i
    .exec(String(headers["content-type"]||""));
   const delim=boundary?.[1]||boundary?.[2];
   if(!delim||/[\r\n]/.test(delim))throw Error("imap_multipart_boundary_missing");
   const parts=("\n"+body.replace(/\r/g,"")).split("\n--"+delim);
   if(parts.length<2||parts.length>20)throw Error("imap_multipart_invalid");
   const all=[];
   for(let i=1;i<parts.length;i++){
    let item=parts[i];
    if(item.startsWith("--"))break;
    item=item.replace(/^\n/,"").replace(/\n$/,"");
    if(!item.trim())continue;
    all.push(...textParts(item,depth+1));
   }
   return all;
  }
  if(!/^text\/(?:plain|html)\b/.test(type))return [];
  let value=bodyTransfer(body,headers);
  if(type.startsWith("text/html")){
   value=value.replace(/<(?:script|style|head|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|head|svg)>/gi," ")
    .replace(/<(?:br|\/p|\/div|\/li)\b[^>]*>/gi,"\n")
    .replace(/<[^>]*>/g," ")
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi,x=>{
     const map={"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'","&nbsp;":" "};
     const lo=x.toLowerCase();if(map[lo])return map[lo];
     const num=lo.startsWith("&#x")?parseInt(lo.slice(3,-1),16):parseInt(lo.slice(2,-1),10);
     return num>0&&num<0x110000?String.fromCodePoint(num):" ";
    });
  }
  return [{plain:type.startsWith("text/plain"),text:value.slice(0,20000)}];
 }
 async function hexHash(value){
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value)));
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 }
 export async function parseInboundMime(raw,receivedAt){
  if(typeof raw!=="string"||raw.length<20||raw.length>132000)throw Error("imap_mime_invalid_size");
  const {headers}=headerBlock(raw);
  const candidates=[...new Set((headers.from||"").match(email)?.map(x=>x.toLowerCase())||[])];
  if(candidates.length!==1||!headers.from)throw Error("imap_sender_ambiguous");
  const parts=textParts(raw);
  if(!parts.length)throw Error("imap_mime_no_readable_text");
  const prose=parts.filter(x=>!x.dsn);
  const preferred=prose.filter(x=>x.plain).length?prose.filter(x=>x.plain):prose;
  // Preserve only the DSN status + original generated Message-ID, not the
  // quoted original commercial email. This is needed for exact bounce linking.
  const senderIsMailer=/^(?:mailer-daemon|postmaster)@/i.test(candidates[0]);
  const selected=senderIsMailer?[...preferred,...parts.filter(x=>x.dsn)]:preferred;
  let body=selected.map(x=>x.text).join("\n").replace(/\r/g,"").slice(0,20000);
  const subject=decodeWord(headers.subject||"").replace(/[\r\n]/g," ").slice(0,300);
  if(subject.trim().toLowerCase()==="message was bounced back"){
   const envelope={head_from:{mail_address:candidates[0]}};
   const plainNotice=identifyLarkBounce(envelope,body);
   if(plainNotice?.is_notice&&!plainNotice.valid){
    const alternatives=prose.filter(part=>!part.plain&&identifyLarkBounce(envelope,part.text)?.valid);
    if(alternatives.length===1)body=alternatives[0].text.replace(/\r/g,"").slice(0,20000);
   }
  }
  if(!body.trim())throw Error("imap_mime_blank_body");
  const originalId=String(headers["message-id"]||"").trim();
  return {
   message_id:"imap:"+await hexHash(raw),
   original_message_id:/^<[^<>\r\n]{5,250}>$/.test(originalId)?originalId:null,
   head_from:{mail_address:candidates[0]},
   subject,
   body,receivedAt,
   auto_submitted:/^auto-(?:replied|generated)/i.test(String(headers["auto-submitted"]||"")),
   headers:{
    "content-type":String(headers["content-type"]||"").slice(0,300),
    "in-reply-to":String(headers["in-reply-to"]||"").slice(0,300),
    "auto-submitted":String(headers["auto-submitted"]||"").slice(0,100)
   }
  };
 }
