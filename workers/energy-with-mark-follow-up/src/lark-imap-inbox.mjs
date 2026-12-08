// Read-only bounded Lark IMAP Inbox; caller advances cursor only after CRM commit.
import {planSelectedMimeParts,composeSelectedMime} from "./imap-mime-parts.mjs";
 const encoder=new TextEncoder(),decoder=new TextDecoder();
 const MAILBOX="mark@energywithmark.com.au";
 const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
 const MAX_MESSAGE_BYTES=131072,MAX_MESSAGES=16,MAX_SEARCH_RESULTS=4000;
 const MAX_HEADER_REVIEW_BYTES=8192,MAX_OVERSIZE_REVIEWS=3;
 const MAX_BATCH_WALL_MILLISECONDS=25000;
 function credential(value){
  if(typeof value!=="string"||!value||value.length>256||/[\r\n\0]/.test(value))throw Error("imap_invalid_mail_credential");
  return value;
 }
 function quote(value){return '"'+String(value).replace(/\\/g,"\\\\").replace(/"/g,'\\"')+'"';}
 function bounded(action){
  let timer;
  return Promise.race([action,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("imap_io_timeout")),12000);})])
   .finally(()=>clearTimeout(timer));
 }
 function join(a,b){
  const c=new Uint8Array(a.length+b.length);c.set(a);c.set(b,a.length);return c;
 }
 async function openSocket(connect){
  const socket=connect({hostname:"imap.larksuite.com",port:993},{secureTransport:"on"});
  try{await bounded(socket.opened);}catch(e){try{await socket.close();}catch{}throw e;}
  const reader=socket.readable.getReader(),writer=socket.writable.getWriter();
  let pending=new Uint8Array(0);
  async function refill(){
   const chunk=await bounded(reader.read());if(chunk.done)throw Error("imap_connection_closed");
   pending=join(pending,chunk.value);
   if(pending.length>MAX_MESSAGE_BYTES+32768)throw Error("imap_protocol_buffer_oversize");
  }
  async function line(){
   for(;;){
    let end=-1;
    for(let i=0;i<pending.length-1;i++)if(pending[i]===13&&pending[i+1]===10){end=i;break;}
    if(end>=0){
     if(end>65536)throw Error("imap_response_line_oversize");
     const value=decoder.decode(pending.slice(0,end));pending=pending.slice(end+2);return value;
    }
    if(pending.length>65536)throw Error("imap_response_line_oversize");
    await refill();
   }
  }
  async function bytes(n){
   if(!Number.isInteger(n)||n<0||n>MAX_MESSAGE_BYTES)throw Error("imap_message_too_large");
   const out=new Uint8Array(n);let offset=0;
   while(offset<n){
    if(!pending.length)await refill();
    const count=Math.min(n-offset,pending.length);
    out.set(pending.subarray(0,count),offset);pending=pending.slice(count);offset+=count;
   }
   return out;
  }
  return {line,bytes,write:async s=>bounded(writer.write(encoder.encode(s))),
   close:async()=>{try{reader.releaseLock();writer.releaseLock();await bounded(socket.close());}catch{}}};
 }
 function uidValidity(lines){
  const values=[...new Set(lines.map(l=>/\[UIDVALIDITY\s+(\d+)\]/i.exec(l)).filter(Boolean).map(x=>x[1]))];
  if(values.length!==1||!Number.isSafeInteger(Number(values[0]))||Number(values[0])<1)
   throw Error("imap_uidvalidity_missing");
  return values[0];
 }
 function internalDate(value){
  const quoted=/\bINTERNALDATE\s+"([^"\r\n]{10,96})"/i.exec(value);
  if(!quoted)throw Error("imap_internaldate_missing");
  const date=quoted[1].replace(/\s+/g," ").trim();
  // Lark's mail API represents internal_date as epoch milliseconds. If the
  // gateway returns that representation in IMAP, accept only unambiguous
  // 10-digit seconds or 13-digit milliseconds within the valid date range.
  if(/^(?:\d{10}|\d{13})$/.test(date)){
   const millis=Number(date)*(date.length===10?1000:1);
   if(!Number.isSafeInteger(millis)||millis<Date.UTC(2000,0,1)||
      millis>Date.UTC(2100,11,31,23,59,59,999))
    throw Error("imap_internaldate_epoch_invalid");
   return new Date(millis).toISOString();
  }
  // RFC3501: 22-Nov-2026 10:20:00 +1100. Also accept validated
  // RFC5322 weekday/month and ISO-8601 variants used by mail gateways.
  // Never fall back to the untrusted sender Date header or Date.parse().
  const textual=/^(?:[A-Za-z]{3},?\s+)?(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?\s+(Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.exec(date);
  const iso=!textual&&/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.exec(date);
  if(!textual&&!iso)throw Error("imap_internaldate_format_unrecognised");
  let year,month,day,hour,minute,second,fraction,zone;
  if(textual){
   [,day,month,year,hour,minute,second,fraction,zone]=textual;
   month=MONTHS.findIndex(s=>s.toLowerCase()===month.toLowerCase())+1;
  }else{
   [,year,month,day,hour,minute,second,fraction,zone]=iso;
   month=Number(month);
  }
  year=Number(year);day=Number(day);hour=Number(hour);
  minute=Number(minute);second=Number(second);
  const milliseconds=fraction?Number(fraction.padEnd(3,"0").slice(0,3)):0;
  if(!Number.isSafeInteger(year)||year<1970||year>2100||
     !Number.isInteger(month)||month<1||month>12||
     day<1||day>31||hour<0||hour>23||minute<0||minute>59||
     second<0||second>59)throw Error("imap_internaldate_invalid");
  const base=Date.UTC(year,month-1,day,hour,minute,second,milliseconds);
  const calendar=new Date(base);
  if(calendar.getUTCFullYear()!==year||calendar.getUTCMonth()!==month-1||
     calendar.getUTCDate()!==day)throw Error("imap_internaldate_calendar_invalid");
  let offset=0;
  if(!/^(?:Z|UTC|GMT)$/i.test(zone)){
   const z=/^([+-])(\d{2}):?(\d{2})$/.exec(zone);
   if(!z)throw Error("imap_internaldate_timezone_invalid");
   const h=Number(z[2]),min=Number(z[3]);
   if(h>14||min>59||(h===14&&min!==0))throw Error("imap_internaldate_timezone_invalid");
   offset=(z[1]==="+"?1:-1)*(h*60+min)*60000;
  }
  const utc=base-offset;
  if(!Number.isFinite(utc))throw Error("imap_internaldate_invalid");
  return new Date(utc).toISOString();
 }
 // FETCH response data items may arrive in arbitrary order. A missing or
 // invalid server date is a hold, NEVER a guessed reply timestamp.
 function optionalInternalDate(value){
  if(!/\bINTERNALDATE\b/i.test(value))return null;
  try{return internalDate(value);}catch{return null;}
 }
 function searchIds(lines){
  if(lines.some(l=>!l.startsWith("* SEARCH")))throw Error("imap_unexpected_search_response");
  const text=lines.filter(l=>l.startsWith("* SEARCH")).join(" ").replace(/\* SEARCH/g," ").trim();
  if(!text)return [];
  if(!/^\d+(?:\s+\d+)*$/.test(text))throw Error("imap_invalid_search_result");
  const ids=text.split(/\s+/).map(Number);
  if(ids.length>MAX_SEARCH_RESULTS||ids.some(x=>!Number.isSafeInteger(x)||x<1))
   throw Error("imap_search_backlog_too_large");
  return [...new Set(ids)].sort((a,b)=>a-b);
 }
 function since(now){
  const d=new Date(now.getTime()-35*86400000);
  return String(d.getUTCDate()).padStart(2,"0")+"-"+MONTHS[d.getUTCMonth()]+"-"+d.getUTCFullYear();
 }
 // Reads up to eight unprocessed Inbox messages, oldest first, without setting Seen.
 export async function readLarkImapInbox({connect,password,checkpoint=null,now=new Date(),reviewUids=[],oversizeReviewUids=[],oversizeContentUid=null}){
  if(typeof connect!=="function")throw Error("imap_connector_unavailable");
  credential(password);const io=await openSocket(connect);let serial=0;
  // One sanitised protocol-shape diagnostic per run, never mailbox content.
  let dateDiagnosticLogged=false,reviewFetchFailed=false;
  const tag=()=> "ewm"+String(++serial).padStart(4,"0");
  async function command(cmd){
   const name=tag();await io.write(name+" "+cmd+"\r\n");const lines=[];
   for(let count=0;count<250;count++){
    const l=await io.line();
    if(l.startsWith(name+" ")){
     if(!new RegExp("^"+name+" OK(?:\\s|$)","i").test(l))throw Error("imap_command_rejected");
     return lines;
    }
    if(l.startsWith("+")||/\{\d+\}$/.test(l))throw Error("imap_unexpected_literal");
    lines.push(l);
   }
   throw Error("imap_response_too_large");
  }
  async function fetch(uid){
   // RFC822.SIZE is metadata-only. Never request a full oversized attachment;
   // return a hold marker so smaller Inbox messages can still be reconciled.
   const inventory=await command("UID FETCH "+uid+" (UID RFC822.SIZE)");
   const sizes=inventory.map(line=>{
    const m=/^\*\s+\d+\s+FETCH\s+\((.*)\)$/i.exec(line);
    if(!m||!new RegExp("\\bUID\\s+"+uid+"\\b","i").test(m[1]))
     throw Error("imap_size_inventory_invalid");
    const match=/\bRFC822\.SIZE\s+(\d+)\b/i.exec(m[1]);
    if(!match||!Number.isSafeInteger(Number(match[1])))
     throw Error("imap_size_inventory_invalid");
    return Number(match[1]);
   });
   if(sizes.length!==1||sizes[0]<1)throw Error("imap_size_inventory_invalid");
   if(sizes[0]>MAX_MESSAGE_BYTES)return {uid,oversize:true,sizeBytes:sizes[0]};
   const name=tag();
   await io.write(name+" UID FETCH "+uid+" (UID INTERNALDATE BODY.PEEK[])\r\n");
   let raw=null,receivedAt=null,bodyResponseHadDateToken=false;
   for(let i=0;i<40;i++){
    const l=await io.line();
    if(/\bINTERNALDATE\b/i.test(l))bodyResponseHadDateToken=true;
    if(l.startsWith(name+" ")){
     if(!new RegExp("^"+name+" OK(?:\\s|$)","i").test(l)||raw===null)
      throw Error("imap_fetch_incomplete");
     if(!receivedAt){
      // Some IMAP servers omit INTERNALDATE from a multi-attribute FETCH.
      // Retry metadata only, with no BODY and no invented timestamp.
      const dated=await command("UID FETCH "+uid+" (UID INTERNALDATE)");
      const candidates=dated.filter(line=>
       /^\*\s+\d+\s+FETCH\s+\(/i.test(line)&&/\bINTERNALDATE\b/i.test(line));
      if(candidates.length>1)throw Error("imap_date_metadata_ambiguous");
      if(candidates.length===1){
       // A UID FETCH for a single UID can return a single FETCH response
       // containing INTERNALDATE but omitting an explicit UID attribute on
       // some servers. Trust the sole FETCH response only when its optional
       // UID does not contradict the requested message.
       const replyUid=/\bUID\s+(\d+)\b/i.exec(candidates[0]);
       if(replyUid&&Number(replyUid[1])!==uid)
        throw Error("imap_date_metadata_uid_mismatch");
       receivedAt=optionalInternalDate(candidates[0]);
      }
      if(!receivedAt&&!dateDiagnosticLogged){
       dateDiagnosticLogged=true;
       const metadata=candidates.length===1?candidates[0]:"";
       // Shape-only fields. No UID, sender, subject, date values or bytes.
       console.warn("ewm_imap_date_protocol_shape",JSON.stringify({
        body_response_had_date_token:bodyResponseHadDateToken,
        metadata_fetch_lines:Math.min(250,dated.length),
        metadata_candidates:candidates.length,
        metadata_echoed_uid:/\bUID\s+\d+\b/i.test(metadata),
        metadata_quoted_date:/\bINTERNALDATE\s+"[^"\r\n]{6,80}"/i.test(metadata),
        metadata_date_nil:/\bINTERNALDATE\s+NIL\b/i.test(metadata)
       }));
      }
     }
     if(!receivedAt)return {uid,unreadable:true,reason:"missing_internaldate",sizeBytes:sizes[0]};
     return {uid,raw,receivedAt};
    }
    const literal=/\{(\d+)\}$/.exec(l);
    if(literal){
     if(raw!==null||!/^\*\s+\d+\s+FETCH\s+\(/i.test(l)||
        !new RegExp("\\bUID\\s+"+uid+"\\b").test(l)||!/BODY(?:\.PEEK)?\[\]/i.test(l))
       throw Error("imap_fetch_unexpected_literal");
     receivedAt=optionalInternalDate(l)||receivedAt;
     raw=decoder.decode(await io.bytes(Number(literal[1])));
     if(raw.includes("\uFFFD"))throw Error("imap_fetch_invalid_utf8");
    }else{
     receivedAt=optionalInternalDate(l)||receivedAt;
     // A valid untagged FETCH response may put INTERNALDATE after the
     // literal, before the closing ')' instead of before BODY[].
     if(!l.startsWith("* ")&&!/^\s*(?:\)|INTERNALDATE\b|UID\b|FLAGS\b|RFC822\.SIZE\b)/i.test(l))
      throw Error("imap_fetch_malformed");
    }
   }
   throw Error("imap_fetch_oversize");
  }

  // RFC 3501 header-fields FETCH retrieves no message body or attachment.
  // This is prioritisation evidence only, NEVER proof that a full email was
  // reconciled; caller must keep every oversized UID on the unresolved ledger.
  async function triageOversizeHeader(uid,includeHeaders=false){
   const name=tag();
   await io.write(name+" UID FETCH "+uid+
    " (UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT AUTO-SUBMITTED CONTENT-TYPE MESSAGE-ID IN-REPLY-TO)])\r\n");
   let header=null,seen=0;
   for(let i=0;i<25;i++){
    const l=await io.line();
    if(l.startsWith(name+" ")){
     if(!new RegExp("^"+name+" OK(?:\\s|$)","i").test(l)||seen!==1||header===null)
      throw Error("imap_header_triage_incomplete");
     const rows=header.replace(/\r/g,"").split("\n"),headers={};let current=null;
     for(const raw of rows){
      if(!raw)continue;
      if(/^[ \t]/.test(raw)){
       if(!current)throw Error("imap_header_triage_unreadable");
       headers[current]+=" "+raw.trim();continue;
      }
      const m=/^([A-Za-z0-9-]{1,70}):[ \t]*(.*)$/.exec(raw);
      if(!m)throw Error("imap_header_triage_unreadable");
      current=m[1].toLowerCase();
      if(headers[current]!==undefined)throw Error("imap_header_triage_ambiguous");
      headers[current]=m[2].slice(0,2048);
     }
     const from=String(headers.from||"");
     const emails=[...new Set(from.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig)||[])];
     if(emails.length!==1)throw Error("imap_header_triage_sender_ambiguous");
     const sender=emails[0].toLowerCase(),subject=String(headers.subject||"");
     let category="other";
     if(/^(?:mailer-daemon|postmaster)@/.test(sender))category="possible_bounce";
     else if(/\b(?:unsubscribe|remove.me|do.not.contact|opt.out|stop.contacting)\b/i.test(subject))category="possible_optout";
     return includeHeaders?{category,headers}:category;
    }
    const literal=/\{(\d+)\}$/.exec(l);
    if(literal){
     if(seen||! /^\*\s+\d+\s+FETCH\s+\(/i.test(l)||
        !new RegExp("\\bUID\\s+"+uid+"\\b","i").test(l))
      throw Error("imap_header_triage_wrong_uid");
     const size=Number(literal[1]);
     if(!Number.isSafeInteger(size)||size<1||size>MAX_HEADER_REVIEW_BYTES)
      throw Error("imap_header_triage_too_large");
     header=decoder.decode(await io.bytes(size));
     if(header.includes("\uFFFD"))throw Error("imap_header_triage_invalid_utf8");
     seen++;
    }else if(l!==""&&!/^\s*\)?\s*$/.test(l))
     throw Error("imap_header_triage_malformed");
   }
   throw Error("imap_header_triage_timeout");
  }

  // Oversized messages are never retrieved in full. For one older held
  // message, obtain a complete bounded BODYSTRUCTURE tree, then request only
  // the small explicitly enumerated text and delivery-status leaf sections.
  // Binary attachments and embedded original message bodies stay on Lark.
  async function fetchSelectedOversize(uid,validity){
   const triage=await triageOversizeHeader(uid,true);
   const dates=await command("UID FETCH "+uid+" (UID INTERNALDATE)");
   const dateLines=dates.filter(line=>/^\*\s+\d+\s+FETCH\s+\(/i.test(line));
   if(dateLines.length!==1)throw Error("imap_selective_date_ambiguous");
   const replyUid=/\bUID\s+(\d+)\b/i.exec(dateLines[0]);
   if(!replyUid||Number(replyUid[1])!==uid)throw Error("imap_selective_date_wrong_uid");
   const receivedAt=optionalInternalDate(dateLines[0]);
   if(!receivedAt)throw Error("imap_selective_date_missing");
   const structure=await command("UID FETCH "+uid+" (UID BODYSTRUCTURE)");
   if(structure.length!==1)throw Error("imap_selective_structure_ambiguous");
   const planned=planSelectedMimeParts(structure[0],uid);
   const textParts=[];
   for(const part of planned){
    const name=tag(),section=part.section;
    await io.write(name+" UID FETCH "+uid+" (UID BODY.PEEK["+section+"])\r\n");
    let content=null,count=0;
    for(let i=0;i<12;i++){
     const line=await io.line();
     if(line.startsWith(name+" ")){
      if(!new RegExp("^"+name+" OK(?:\\s|$)","i").test(line)||count!==1||content===null)
       throw Error("imap_selective_part_incomplete");
      break;
     }
     const literal=/\{(\d+)\}$/.exec(line);
     if(literal){
      const escaped=section.replace(/\./g,"\\.");
      if(count!==0||!new RegExp("^\\*\\s+\\d+\\s+FETCH\\s+\\(").test(line)||
         !new RegExp("\\bUID\\s+"+uid+"\\b","i").test(line)||
         !new RegExp("\\bBODY(?:\\.PEEK)?\\["+escaped+"\\]","i").test(line))
       throw Error("imap_selective_part_wrong_uid");
      const bytes=Number(literal[1]);
      if(!Number.isSafeInteger(bytes)||bytes<0||bytes>32768)
       throw Error("imap_selective_part_oversize");
      if(bytes!==part.size)throw Error("imap_selective_part_size_mismatch");
      content=decoder.decode(await io.bytes(bytes));
      if(content.includes("\uFFFD"))throw Error("imap_selective_part_bad_encoding");
      count++;
     }else if(line!==""&&!/^\s*\)?\s*$/.test(line))
      throw Error("imap_selective_part_malformed");
     if(i===11)throw Error("imap_selective_part_timeout");
    }
    if(content===null||count!==1)throw Error("imap_selective_part_incomplete");
    textParts.push({...part,body:content});
   }
   return {uid,receivedAt,raw:composeSelectedMime({
    uid,uidvalidity:validity,headers:triage.headers,parts:textParts
   })};
  }
  try{
   if(!/^\* OK(?:\s|$)/i.test(await io.line()))throw Error("imap_greeting_invalid");
   await command("LOGIN "+quote(MAILBOX)+" "+quote(password));
   const inbox=await command('EXAMINE "INBOX"');
   const validity=uidValidity(inbox);
   const exists=inbox.map(line=>/^\*\s+(\d+)\s+EXISTS$/i.exec(line)).find(Boolean)?.[1]??null;
   const uidNext=inbox.map(line=>/\[UIDNEXT\s+(\d+)\]/i.exec(line)).find(Boolean)?.[1]??null;
   if(checkpoint?.uidvalidity&&String(checkpoint.uidvalidity)!==validity)
    throw Error("imap_uidvalidity_changed");
   const last=Number(checkpoint?.lastUid||0);
   if(!Number.isSafeInteger(last)||last<0)throw Error("imap_cursor_invalid");
   const scopeUids=searchIds(await command("UID SEARCH SINCE "+since(now)));
   const sampledAt=new Date().toISOString();
   const ids=scopeUids.filter(x=>x>last);
   const messages=[];
   const batchStarted=Date.now();
   for(const uid of ids.slice(0,MAX_MESSAGES)){
    // Stop before starting another socket fetch if the existing Cron has
    // already spent 25s on this batch. Unread UIDs stay in remaining, and
    // cursor progress is committed only after each CRM reconciliation.
    if(messages.length>0&&Date.now()-batchStarted>MAX_BATCH_WALL_MILLISECONDS)break;
    messages.push(await fetch(uid));
   }
   // Revisit at most three earlier missing-date holds using this existing
   // read-only connection. All UIDs originate from the persisted D1 hold ledger.
   // Keep the replay bounded independently of the main Inbox backlog batch.
   if(!Array.isArray(reviewUids)||reviewUids.length>3||
      reviewUids.some(uid=>!Number.isSafeInteger(uid)||uid<1||uid>last))
    throw Error("imap_review_uid_invalid");
   if(!Array.isArray(oversizeReviewUids)||oversizeReviewUids.length>MAX_OVERSIZE_REVIEWS||
      oversizeReviewUids.some(uid=>!Number.isSafeInteger(uid)||uid<1||uid>last)||
      new Set(oversizeReviewUids).size!==oversizeReviewUids.length||
      oversizeReviewUids.some(uid=>reviewUids.includes(uid)))
    throw Error("imap_oversize_review_uid_invalid");
   if(oversizeContentUid!==null&&(!Number.isSafeInteger(oversizeContentUid)||
      oversizeContentUid<1||oversizeContentUid>last||
      reviewUids.includes(oversizeContentUid)||
      oversizeReviewUids.includes(oversizeContentUid)))
    throw Error("imap_selective_uid_invalid");
   const reviewMessages=[],reviewFailures=[];
   for(const uid of reviewUids){
    try{reviewMessages.push(await fetch(uid));}
    catch{
     // An old held UID can disappear or be malformed. The newly fetched
     // Inbox batch must not be discarded because of a read-only hold retry.
     // Abandon remaining retries if the IMAP stream may be desynchronised.
     // Persisted holds remain unresolved and SMTP release stays blocked.
     reviewFailures.push(uid);
     reviewFetchFailed=true;
     break;
    }
   }
   const oversizedHeaderReviews=[],oversizedHeaderFailures=[];
   if(!reviewFetchFailed&&Date.now()-batchStarted<=MAX_BATCH_WALL_MILLISECONDS){
    for(const uid of oversizeReviewUids){
     try{
      // No original body bytes requested, even for multi-megabyte messages.
      const category=await triageOversizeHeader(uid);
      oversizedHeaderReviews.push({uid,category});
     }catch{
      // An old metadata reply may be invalid or too large. Mark this one
      // for manual review without exposing the header or attempting a send.
      oversizedHeaderFailures.push(uid);
      reviewFetchFailed=true;break;
     }
    }
   }
   let oversizeRecovered=null,oversizeRecoveryFailed=false;
   if(!reviewFetchFailed&&oversizeContentUid!==null&&
      ids.length===messages.length&&Date.now()-batchStarted<15000){
    try{oversizeRecovered=await fetchSelectedOversize(oversizeContentUid,validity);}
    catch{
     oversizeRecoveryFailed=true;reviewFetchFailed=true;
    }
   }
   return {uidvalidity:validity,messages,reviewMessages,reviewFailures,oversizedHeaderReviews,oversizedHeaderFailures,
    oversizeRecovered,oversizeRecoveryFailed,
    remaining:Math.max(0,ids.length-messages.length),
    inventory:{uidvalidity:validity,uidnext:uidNext,exists,scope_uids:scopeUids,sampled_at:sampledAt,window_since:since(now)},
    checkedAt:now.toISOString(),ready:true};
  }finally{
   // A failed held-UID FETCH may leave an incomplete IMAP response on the
   // stream. Closing it is safer and faster than attempting another command.
   if(!reviewFetchFailed){try{await command("LOGOUT");}catch{}}
   await io.close();
  }
 }
