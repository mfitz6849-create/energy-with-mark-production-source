// One owner-approved message source per campaign. Copy is separate from contact readiness
// and sending authority; only safe personalisation tokens are substituted.
export const GAME_ON_MESSAGE_CAMPAIGN_ID="f6b74e38-48ae-472e-94ac-e4e8075f4102";
const TOKENS=new Set(["club_name","first_name","verified_fact_sentence","site_url"]);
export const GAME_ON_SIGNATURE=[
 "Mark Fitzpatrick",
 "Renewable Energy Specialist",
 "Energy With Mark",
 "Solar • Batteries • Energy Advice",
 "0434 151 237",
 "mark@energywithmark.com.au",
 "https://energywithmark.com.au/"
].join("\n");
export const GAME_ON_DEFAULT_MESSAGE=Object.freeze({
 revision:1,
 subject:"Game On funding – getting {{club_name}} ready for Round 2",
 body:`Hi {{first_name}},

I'm Mark from Energy With Mark. {{verified_fact_sentence}}

I wanted to let you know about a funding opportunity: Game On: Teaming Up for Climate Action is an Australian Government funding program helping eligible sporting clubs improve their facilities through upgrades such as solar, batteries and energy-efficient equipment.

In Round 1, grants of $25,000 to $100,000 were available to eligible clubs. Round 2 is expected to open in early 2027, with final funding amounts and conditions still to be confirmed.

After helping several clubs apply for funding in Round 1, my advice is to begin preparing early. Round 1 closed ahead of schedule because of high demand. When available funding was oversubscribed, applications were considered in the order they were received, provided they met the program requirements. Applying early did not guarantee funding.

Having quotes, necessary approvals and supporting documentation ready before applications open puts {{club_name}} in a much better position to apply promptly.

I don't know which facilities, buildings or electricity accounts {{club_name}} controls, but I'd be happy to help explore whether there may be a suitable project worth preparing for Round 2.

Would a free, no-obligation initial review of any facilities or electricity accounts {{club_name}} is responsible for be useful?

Cheers,`
});
const GAME_ON_PROGRAM_DESCRIPTION="Game On: Teaming Up for Climate Action is an Australian Government funding program helping eligible sporting clubs improve their facilities through upgrades such as solar, batteries and energy-efficient equipment.";
export const SAMPLE_GENERIC_MESSAGE=Object.freeze({
 revision:0,subject:"A quick energy question for {{club_name}}",
 body:`Hi {{first_name}},

I'm Mark from Energy With Mark. {{verified_fact_sentence}}

I help Australian businesses and community organisations review electricity costs and explore whether solar or batteries are worth considering.

I wouldn't assume which facilities or electricity accounts your organisation manages. Would a free, no-obligation initial energy review be useful?

You can also see how I work at {{site_url}}.`
});
export function validateCampaignMessage(subject,body){
 if(typeof subject!=="string"||typeof body!=="string")return "Enter a subject and email message.";
 const s=subject.trim(),b=body.trim();
 if(s.length<10||s.length>180||b.length<90||b.length>5000)return "Keep the subject under 180 characters and message between 90 and 5,000 characters.";
 if(/[\r\n\x00-\x1f\x7f]/.test(s)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(b))
  return "Use ordinary plain-text email copy, without control characters.";
 if(/unsubscribe\s*:\s*https?:\/\/|acquisition-unsubscribe\?token=/i.test(b))
  return "The CRM adds the recipient-specific unsubscribe link automatically.";
 const tokens=[...s.matchAll(/{{([^}]+)}}/g),...b.matchAll(/{{([^}]+)}}/g)];
 if(tokens.some(x=>!TOKENS.has(x[1]))||/{{|}}/.test((s+"\n"+b).replace(/{{(?:club_name|first_name|verified_fact_sentence|site_url)}}/g,"")))
  return "Use only {{club_name}}, {{first_name}}, {{verified_fact_sentence}} or {{site_url}} for personalisation.";
 return null;
}
export function validateGameOnMessage(subject,body,{allowLegacy=false}={}){
 const base=validateCampaignMessage(subject,body);
 if(base)return base;
 const s=subject.trim(),b=body.trim();
 if(!/Game On funding/i.test(s)||!/{{club_name}}/.test(s)||!/Round 2/i.test(s))
  return "Keep Game On funding and Round 2 in the subject, with {{club_name}} personalisation.";
 const required=[
  [/{{first_name}}/i,"a personalised greeting"],
  [/{{verified_fact_sentence}}/i,"the source-verified club fact opening"],
  [new RegExp(GAME_ON_PROGRAM_DESCRIPTION.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"i"),"the approved Game On program description"],
  [/Round 2 is expected to open in early 2027/i,"the expected Round 2 timing"],
  [/helping several clubs apply for funding in Round 1/i,"Mark's Round 1 experience"],
  [/begin preparing early/i,"early preparation advice"],
  [/quotes/i,"quotes"],
  [/approvals/i,"necessary approvals"],
  [/supporting documentation/i,"supporting documentation"],
  [/I don't know which facilities, buildings or electricity accounts {{club_name}} controls/i,"the facility and account control qualification"],
  [/free, no-obligation initial review/i,"the free initial review offer"]
 ];
 if(allowLegacy&&!/\$25,000 to \$100,000/.test(b)){
  required.push(
   [/Round 1 closed early because of high demand/i,"Round 1's early closure due to high demand"],
   [/When funding capacity was exceeded, application order mattered/i,"the conditional application-order explanation"],
   [/did not guarantee an award/i,"the no-guarantee qualification"]
  );
 }else{
  required.push(
   [/In Round 1, grants of \$25,000 to \$100,000 were available to eligible clubs/i,"the verified Round 1 grant amount"],
   [/final funding amounts and conditions still to be confirmed/i,"the unconfirmed Round 2 funding conditions"],
   [/Round 1 closed ahead of schedule because of high demand/i,"Round 1's early closure due to high demand"],
   [/When available funding was oversubscribed, applications were considered in the order they were received/i,"the conditional application-order explanation"],
   [/provided they met the program requirements/i,"the funding eligibility qualification"],
   [/Applying early did not guarantee funding/i,"the no-guarantee qualification"],
   [/Having quotes, necessary approvals and supporting documentation ready before applications open/i,"the practical early preparation advice"],
   [/Would a free, no-obligation initial review of any facilities or electricity accounts {{club_name}} is responsible for be useful\?/i,"the club-specific facilities question"]
  );
 }
 for(const [pattern,label] of required)if(!pattern.test(b))return "Keep "+label+" in every Game On first-contact email.";
 if((b.match(/\?/g)||[]).length!==1)return "Use one simple question to invite a reply.";
 if(/Mark Fitzpatrick|Renewable Energy Specialist|0434 151 237|mark@energywithmark\.com\.au|energywithmark\.com\.au\//i.test(b))
  return "The CRM adds the single approved signature automatically.";
 return null;
}
export function campaignMessage(c){
 if(!c||typeof c!=="object")return null;
 const m=c.email_message;
 const validation=c.id===GAME_ON_MESSAGE_CAMPAIGN_ID?
  (subject,body)=>validateGameOnMessage(subject,body,{allowLegacy:m?.revision<=5}):validateCampaignMessage;
 if(m&&Number.isInteger(m.revision)&&m.revision>=1&&!validation(m.subject,m.body))
  return {revision:m.revision,subject:m.subject,body:m.body};
 if(c.id===GAME_ON_MESSAGE_CAMPAIGN_ID)return GAME_ON_DEFAULT_MESSAGE;
 return null;
}
export function messageForEditor(c){
 const stored=c?.email_message;
 if(stored&&Number.isInteger(stored.revision)&&stored.revision>=1&&
  !validateCampaignMessage(stored.subject,stored.body))
  return {revision:stored.revision,subject:stored.subject,body:stored.body};
 return campaignMessage(c)||SAMPLE_GENERIC_MESSAGE;
}
export function renderCampaignMessage(c,p,verifiedFact,unsubscribeUrl){
 const m=campaignMessage(c);
 if(!m)return null;
 const org=String(p?.organization_name||"").trim().replace(/[\r\n<>]/g,"").slice(0,160);
 if(!org||!/^https:\/\/energywithmark\.com\.au\/api\/acquisition-unsubscribe\?token=[A-Za-z0-9_-]+$/.test(String(unsubscribeUrl||"")))
  throw Error("Missing verified organisation or recipient-specific unsubscribe link.");
 const raw=String(p?.contact_name||"").trim().split(/\s+/)[0]||"";
 const first=/^[\p{L}][\p{L}'-]{0,27}$/u.test(raw)&&!/^(owner|manager|admin|office|team|enquiries|contact|support|sales|hello)$/i.test(raw)?raw:"there";
 const fact=String(verifiedFact||"").trim().replace(/[.!?]+$/,"");
 const goodFact=fact.length>=16&&fact.length<=150&&!/https?:\/\/|@|[\r\n<>]|\b(?:unverified|unknown|possibly|maybe|estimate|grant awarded)\b/i.test(fact);
 if(c.id===GAME_ON_MESSAGE_CAMPAIGN_ID&&!goodFact)
  throw Error("A verified, relevant club fact is required for a Game On first-contact email.");
 const values={club_name:org,first_name:first,
  verified_fact_sentence:goodFact?"I noticed "+fact+".":"",
  site_url:"https://energywithmark.com.au/"};
 const render=s=>String(s).replace(/{{(club_name|first_name|verified_fact_sentence|site_url)}}/g,(_,k)=>values[k]);
 const subject=render(m.subject).replace(/[\r\n]/g,"").trim();
 const renderedBody=render(m.body).replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
 if(c.id===GAME_ON_MESSAGE_CAMPAIGN_ID&&/Mark Fitzpatrick|Renewable Energy Specialist|0434 151 237|mark@energywithmark\.com\.au/i.test(renderedBody))
  throw Error("Keep the Game On signature out of the editable body; it is added once automatically.");
 const signedBody=c.id===GAME_ON_MESSAGE_CAMPAIGN_ID?renderedBody+"\n\n"+GAME_ON_SIGNATURE:renderedBody;
 const body=signedBody+"\n\nIf you'd rather not receive another email from me, unsubscribe: "+unsubscribeUrl;
 if(subject.length>180||body.length>8000)throw Error("Rendered campaign message is too long.");
 return {subject,body,revision:m.revision};
}
