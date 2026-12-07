// Energy With Mark: fail-closed IMAP correspondence check and SMTP submission.
// Uses the existing Lark mailbox and a dedicated mail-client app password.
// No Lark developer API calls, D1 queries, credential logging or new schedules.
const FROM='mark@energywithmark.com.au';
const ADDRESS=/^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$/i;
const encoder=new TextEncoder();
const decoder=new TextDecoder();
const INVALID='invalid_mail_configuration';
// Bound network waits. A stalled IMAP/SMTP server cannot hold a Cron forever.
async function bounded(promise){
 let timeout;
 try{return await Promise.race([promise,new Promise((_,reject)=>{
  timeout=setTimeout(()=>reject(Error('mail_transport_timeout')),12000);
 })]);}finally{clearTimeout(timeout);}
}

function address(value){
 const result=String(value||'').trim().toLowerCase();
 if(result.length>254||!ADDRESS.test(result)||/[\r\n<>]/.test(result))throw Error(INVALID);
 return result;
}
function credential(value){
 if(typeof value!=='string'||!value||value.length>256||/[\r\n\x00]/.test(value))throw Error(INVALID);
 return value;
}
function b64(value){
 const bytes=encoder.encode(value);
 let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
 return btoa(binary);
}
function quoted(value){
 return '"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
}

async function lineSocket(connector,host,port){
 const socket=connector({hostname:host,port},{secureTransport:'on'});
 try{await bounded(socket.opened);}catch(error){try{await socket.close();}catch{}throw error;}
 const reader=socket.readable.getReader(),writer=socket.writable.getWriter();
 let buffer='',textDecoder=new TextDecoder();
 return {
  async line(){
   for(;;){
    const end=buffer.indexOf('\r\n');
    if(end>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+2);return line;}
    const part=await bounded(reader.read());
    if(part.done)throw Error('mail_socket_closed');
    buffer+=textDecoder.decode(part.value,{stream:true});
    if(buffer.length>131072)throw Error('mail_protocol_oversize');
   }
  },
  async write(value){await bounded(writer.write(encoder.encode(value)));},
  async close(){try{reader.releaseLock();writer.releaseLock();await bounded(socket.close());}catch{}},
 };
}
async function smtpReply(io,expected){
 let line=await io.line();
 if(!/^\d{3}[ -]/.test(line))throw Error('smtp_invalid_reply');
 const code=Number(line.slice(0,3));
 const lines=[line];
 for(let i=0;line[3]==='-';i++){
  if(i>50)throw Error('smtp_reply_oversize');
  line=await io.line();
  if(!/^\d{3}[ -]/.test(line)||Number(line.slice(0,3))!==code)throw Error('smtp_invalid_reply');
  lines.push(line);
 }
 if(!expected.includes(code))throw Error('smtp_rejected_'+code);
 return lines.join('\n');
}
async function smtpCommand(io,command,expected){await io.write(command+'\r\n');return smtpReply(io,expected);}
function dotStuff(raw){
 if(typeof raw!=='string'||raw.length>160000||!raw.includes('\r\n\r\n'))throw Error('smtp_invalid_mime');
 const normalized=raw.replace(/\r?\n/g,'\r\n');
 return normalized.replace(/(^|\r\n)\./g,'$1..').replace(/\r\n$/,'')+'\r\n.\r\n';
}
export async function submitLarkSmtp({connect,email=FROM,password,to,mime}){
 if(typeof connect!=='function')throw Error('smtp_connector_unavailable');
 const user=address(email),recipient=address(to),pass=credential(password);
 if(user!==FROM)throw Error(INVALID);
 const data=dotStuff(mime);
 const io=await lineSocket(connect,'smtp.larksuite.com',465);
 let dataStarted=false;
 try{
  await smtpReply(io,[220]);
  const hello=await smtpCommand(io,'EHLO energywithmark.com.au',[250]);
  const authLine=hello.split('\n').find(line=>/^250[ -]AUTH\s/i.test(line));
  const mechanisms=authLine?authLine.toUpperCase():'';
  if(/\bPLAIN\b/.test(mechanisms)){
   await smtpCommand(io,'AUTH PLAIN '+b64('\x00'+user+'\x00'+pass),[235]);
  }else if(/\bLOGIN\b/.test(mechanisms)){
   await smtpCommand(io,'AUTH LOGIN',[334]);
   await smtpCommand(io,b64(user),[334]);
   await smtpCommand(io,b64(pass),[235]);
  }else throw Error('smtp_auth_not_advertised');
  await smtpCommand(io,'MAIL FROM:<'+user+'>',[250]);
  await smtpCommand(io,'RCPT TO:<'+recipient+'>',[250,251]);
  await smtpCommand(io,'DATA',[354]);
  dataStarted=true;
  await io.write(data);
  await smtpReply(io,[250]);
  // Provider acceptance is not recipient delivery or a Sent-folder receipt.
  try{await smtpCommand(io,'QUIT',[221]);}catch{}
  return {accepted:true};
 }catch(error){
  if(dataStarted){const uncertain=Error('smtp_submission_uncertain');uncertain.submissionMayHaveOccurred=true;throw uncertain;}
  throw error;
 }finally{await io.close();}
}

/**
 * Authentication-only TLS probe. Absolutely no MAIL FROM, RCPT TO or DATA.
 * Uses the existing protected mail-client credential; never exposes it.
 */
export async function verifyLarkSmtpAuthentication({connect,email=FROM,password}){
 if(typeof connect!=='function')throw Error('smtp_connector_unavailable');
 const user=address(email),pass=credential(password);
 if(user!==FROM)throw Error(INVALID);
 const io=await lineSocket(connect,'smtp.larksuite.com',465);
 try{
  await smtpReply(io,[220]);
  const hello=await smtpCommand(io,'EHLO energywithmark.com.au',[250]);
  const authLine=hello.split('\n').find(line=>/^250[ -]AUTH\s/i.test(line));
  const mechanisms=authLine?authLine.toUpperCase():'';
  if(/\bPLAIN\b/.test(mechanisms)){
   await smtpCommand(io,'AUTH PLAIN '+b64('\x00'+user+'\x00'+pass),[235]);
  }else if(/\bLOGIN\b/.test(mechanisms)){
   await smtpCommand(io,'AUTH LOGIN',[334]);
   await smtpCommand(io,b64(user),[334]);
   await smtpCommand(io,b64(pass),[235]);
  }else throw Error('smtp_auth_not_advertised');
  try{await smtpCommand(io,'QUIT',[221]);}catch{}
  return {authenticated:true};
 }finally{await io.close();}
}

async function imapCommand(io,tag,command){
 await io.write(tag+' '+command+'\r\n');
 const lines=[];
 for(let i=0;i<250;i++){
  const line=await io.line();
  if(line.startsWith(tag+' ')){
   if(!new RegExp('^'+tag+' OK(?: |$)','i').test(line))throw Error('imap_command_not_ok');
   return lines;
  }
  if(line.startsWith('+'))throw Error('imap_unexpected_continuation');
  lines.push(line);
 }
 throw Error('imap_response_oversize');
}
function imapFolders(lines){
 const folders=[];
 for(const line of lines){
  const match=/^\* LIST \(([^)]*)\)\s+(?:"[^"]*"|\S+)\s+("(?:[^"\\]|\\.)*"|\S+)$/i.exec(line);
  if(!match)throw Error('imap_folder_list_unreadable');
  const flags=match[1].toLowerCase();
  if(/\\noselect/.test(flags))continue;
  const quotedName=match[2];
  const name=quotedName.startsWith('"')?quotedName.slice(1,-1).replace(/\\([\\"])/g,'$1'):quotedName;
  if(!name||name.length>180)throw Error('imap_folder_name_invalid');
  folders.push({name,sent:/\\sent(?:\s|$)/i.test(flags)||/^sent(?: items)?$/i.test(name)});
 }
 return folders;
}
export async function inspectLarkImapRecipient({connect,email=FROM,password,to}){
 if(typeof connect!=='function')throw Error('imap_connector_unavailable');
 const user=address(email),recipient=address(to),pass=credential(password);
 if(user!==FROM)throw Error(INVALID);
 const io=await lineSocket(connect,'imap.larksuite.com',993);
 let tagNumber=0;
 const command=(text)=>imapCommand(io,'ewm'+String(++tagNumber).padStart(3,'0'),text);
 try{
  const greeting=await io.line();
  if(!/^\* OK\b/i.test(greeting))throw Error('imap_greeting_invalid');
  await command('LOGIN '+quoted(user)+' '+quoted(pass));
  const folders=imapFolders(await command('LIST "" "*"'));
  if(!folders.length||folders.length>50||!folders.some(f=>f.name.toUpperCase()==='INBOX')||!folders.some(f=>f.sent))
   throw Error('imap_mailbox_inventory_incomplete');
  // Every selectable folder, including Archive and Trash: no "no history"
  // finding is permitted if a folder is unreadable.
  for(const folder of folders){
   await command('EXAMINE '+quoted(folder.name)); // read only, no \Seen
   for(const field of ['FROM','TO','CC','BCC']){
    const lines=await command('UID SEARCH '+field+' '+quoted(recipient));
    if(lines.some(line=>/^\* SEARCH\s+\d/i.test(line)))return {safe:false,priorCorrespondence:true};
    if(lines.some(line=>!/^\* SEARCH(?:\s|$)/i.test(line)))throw Error('imap_search_unreadable');
   }
  }
  return {safe:true,priorCorrespondence:false,foldersChecked:folders.length};
 }finally{
  try{await command('LOGOUT');}catch{}
  await io.close();
 }
}
