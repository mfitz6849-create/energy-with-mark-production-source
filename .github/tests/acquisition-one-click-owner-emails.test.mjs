import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const ui=read("../../crm/acquisition/owner-outreach-decisions.mjs");
const html=read("../../crm/acquisition/advanced/index.html");
const css=read("../../crm/acquisition/owner-outreach-decisions.css");
const backend=read("../../functions/api/crm/acquisition-workspace.ts");
const policy=read("../../functions/acquisition-eligibility-review-policy.mjs");

test("the owner sees the full exact email and approves with one explicit click",()=>{
 assert.match(ui,/owner-outreach-full-email/);
 assert.match(ui,/d\.body\|\|"Message unavailable"/);
 assert.match(ui,/To: /);
 assert.match(ui,/Subject: /);
 assert.match(ui,/Approve this exact email for possible automatic sending/);
 assert.match(ui,/approve\.addEventListener\("click"/);
 assert.doesNotMatch(ui,/window\.confirm\(|type="checkbox"|check\.checked|details\.open/);
 assert.match(css,/min-height:50px/);
 assert.match(css,/owner-outreach-full-email/);
});
test("the single decision retains the exact version and explicit future-send acknowledgement",()=>{
 assert.match(ui,/action:"approve_prepared_draft"/);
 assert.match(ui,/draft_id:d\.id/);
 assert.match(ui,/expected_body_sha256:d\.body_sha256/);
 assert.match(ui,/owner_acknowledges_possible_automatic_send:true/);
 assert.match(ui,/response\.status!=="review_ready"/);
 assert.match(ui,/response\.mail_sent!==false/);
 assert.match(ui,/Approval may allow the authorised sending service/);
 assert.match(ui,/Sending is not assumed/);
 assert.doesNotMatch(ui,/action:"prepare_draft"|create_campaign|send_now|publish_now/);
});
test("server remains the authority for exact recipient, consent, suppression, duplicates and delivery",()=>{
 assert.match(backend,/if\(action==="approve_prepared_draft"\)/);
 assert.match(backend,/withApprovedEmailSignature/);
 assert.match(backend,/evaluateOutreachEligibility\(p,c\)/);
 assert.match(backend,/owner_acknowledges_possible_automatic_send!==true/);
 assert.match(backend,/personHold\|\|eventHold/);
 assert.match(backend,/Another message is already awaiting delivery/);
 assert.match(backend,/NOT EXISTS\(SELECT 1 FROM acquisition_outreach_deliveries/);
 assert.match(backend,/status:"review_ready",approved_by_owner:true/);
 assert.match(backend,/mail_sent:false/);
 assert.match(policy,/independent_legal_verification:false/);
});
test("Find Customers prioritises the decision inbox and keeps ordinary research optional",()=>{
 assert.ok(html.indexOf('data-ewm-open="campaigns"')<html.indexOf('data-ewm-open="contact"'));
 assert.match(html,/<details class="ewm-research-tools">/);
 assert.match(html,/data-ewm-open="browse"/);
 assert.match(html,/data-ewm-open="progress"/);
 assert.match(html,/data-ewm-open="businesses"/);
 assert.match(html,/id="owner-outreach-decisions"/);
 assert.match(html,/owner-outreach-decisions\.mjs\?v=20261207-refresh-guard1/);
 assert.match(html,/owner-outreach-decisions\.css\?v=20261031-one-click2/);
 assert.match(html,/All tools and records/);
});
test("held and uncertain records cannot be represented as approved",()=>{
 assert.match(ui,/d\.status!=="held"/);
 assert.match(ui,/d\.delivery_status/);
 assert.match(ui,/d\.campaign_status!=="active"/);
 assert.match(ui,/snapshot\.owner_approval_pending===true/);
 assert.match(ui,/No emails are currently awaiting approval/);
 assert.match(ui,/The system cannot confirm whether any emails require approval/);
 assert.match(html,/possible automatic sending later/);
});

test("Refresh immediately invalidates stale approval controls and prevents overlapping actions",()=>{
 const load=ui.slice(ui.indexOf(" async function load(){"),ui.indexOf('refresh.addEventListener("click",load)'));
 const before=load.slice(0,load.indexOf("const data=await request()"));
 assert.match(before,/if\(busy\|\|loading\)return/);
 assert.match(before,/loading=true/);
 assert.match(before,/latestMatching=\[\];activePolicyId=null/);
 for(const name of ["approveBatch","approveCampaign","pauseCampaign"]){
  assert.ok(before.includes(name+".hidden=true"));
  assert.ok(before.includes(name+".disabled=true"));
 }
 assert.match(before,/launchButton.disabled=true/);
 assert.match(load,/finally\{loading=false;refresh.disabled=false;\}/);
 assert.match(ui,/if\(busy\|\|loading\|\|approveBatch.disabled\|\|approveBatch.hidden\|\|!latestMatching.length\)return/);
 assert.match(ui,/if\(busy\|\|loading\|\|approveCampaign.disabled\|\|approveCampaign.hidden\|\|latestMatching.length<1\)return/);
 assert.match(ui,/if\(busy\|\|loading\|\|approve.disabled\|\|!complete\(\)\)return/);
});


test("A refresh cannot submit stale batch or campaign approval and rejects concurrent refreshes",async()=>{
 const {runInNewContext}=await import("node:vm");
 const nodes=[],ids=new Map(),events=new Map();
 function element(tag){const el={tag,children:[],listeners:{},hidden:false,disabled:false,textContent:"",parentNode:{insertBefore(){}},
  append(...x){this.children.push(...x);},after(){},replaceChildren(...x){this.children=x;},setAttribute(){},
  addEventListener(k,fn){this.listeners[k]=fn;}};nodes.push(el);return el;}
 const document={getElementById(id){if(!ids.has(id))ids.set(id,element("div"));return ids.get(id);},
 createElement:element,createTextNode:s=>s,addEventListener(k,fn){events.set(k,fn);}};
 const draft={id:"11111111-1111-4111-8111-111111111111",body_sha256:"a".repeat(64),body:"Synthetic message",subject:"Synthetic subject",contact_email:"fixture@example.org",campaign_id:"fixture-campaign",sector:"club",status:"held",campaign_status:"active",eligibility_snapshot_json:'{"owner_approval_pending":true}'};
 let reads=0,posts=0,failNext=null;
 const reply=data=>({ok:true,redirected:false,headers:{get:()=> "application/json"},json:async()=>data});
 const fetch=async(url,opts={})=>{
  if(opts.method==="POST"){posts++;throw Error("Unexpected mutation");}
  if(url.endsWith("acquisition-workspace")){reads++;if(reads===2)return new Promise((_,reject)=>{failNext=reject;});return reply({drafts:[draft]});}
  if(url.endsWith("acquisition-launch"))return reply({basis_recorded:1,lark_send_scope_recorded:true,pending_in_active_campaign:1});
  return reply({policies:[]});
 };
 runInNewContext(ui,{document,fetch,Date,console});
 await new Promise(resolve=>setImmediate(resolve));
 const approve=nodes.find(x=>x.textContent==="Approve new campaign scope (no immediate send)");
 const batch=nodes.find(x=>x.textContent==="Approve all displayed emails");
 const launch=nodes.find(x=>x.textContent==="Prepare the first eligible emails");
 const refresh=ids.get("owner-outreach-refresh");
 assert.ok(approve&&!approve.disabled&&!approve.hidden);
 const pending=refresh.listeners.click();
 assert.equal(reads,2);
 assert.equal(approve.disabled,true);assert.equal(approve.hidden,true);
 assert.equal(batch.disabled,true);assert.equal(launch.disabled,true);
 await approve.listeners.click();await batch.listeners.click();
 events.get("ewm:research-triage-loaded")();
 assert.equal(reads,2);assert.equal(posts,0);
 failNext(Error("Synthetic network failure"));await pending;
 assert.equal(approve.disabled,true);assert.equal(approve.hidden,true);
 assert.equal(refresh.disabled,false);
 assert.equal(posts,0);
});
