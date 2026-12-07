import assert from "node:assert/strict";
import test from "node:test";
import { encryptRefreshToken } from "../../functions/api/crm/calendar/_oauth.js";
import { offerConsultationSlots, createConsultationEvent } from "../../functions/api/crm/calendar/_consultations.js";

async function testEnv(privateBusy = [], dbFails = false, scopes = "https://www.googleapis.com/auth/calendar.events.freebusy https://www.googleapis.com/auth/calendar.events.owned") {
  const protectedToken = await encryptRefreshToken("synthetic-refresh-token", "synthetic-token-key");
  const row = {
    provider_email: "mark.fitzpatrick@classaenergy.com.au",
    refresh_token_ciphertext: protectedToken.ciphertext,
    refresh_token_iv: protectedToken.iv,
    scopes,
    status: "connected",
  };
  return {
    DB: { prepare() { return { first: async () => row, bind() { return this; }, all: async () => { if(dbFails)throw new Error("test_db_unavailable");return {results:privateBusy}; } }; } },
    GOOGLE_CLIENT_ID: "synthetic-client-id",
    GOOGLE_CLIENT_SECRET: "synthetic-client-secret",
    GOOGLE_CALENDAR_TOKEN_KEY: "synthetic-token-key",
    GOOGLE_CALENDAR_ALLOWED_EMAIL: "mark.fitzpatrick@classaenergy.com.au",
  };
}

function withFetch(handler, callback) {
  const prior = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve().then(callback).finally(() => { globalThis.fetch = prior; });
}

test("customer appointment offers use live busy data and never create an event", async () => {
  const calls = [];
  await withFetch(async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "synthetic-access-token" });
    if (String(url).endsWith("/freeBusy")) return Response.json({ calendars: { primary: { busy: [] } } });
    throw new Error("unexpected_calendar_request");
  }, async () => {
    const result = await offerConsultationSlots(await testEnv(), Date.parse("2026-10-26T23:30:00.000Z"));
    assert.equal(result.calendar_email, "mark.fitzpatrick@classaenergy.com.au");
    assert.ok(result.slots.length > 0);
    assert.equal(calls.some(call => call.init.method === "POST" && call.url.includes("/events")), false);
  });
});

test("explicit slot confirmation rechecks availability and creates an internal event without inviting the customer", async () => {
  const calls = [];
  const start = "2026-10-27T23:00:00.000Z";
  const end = "2026-10-27T23:45:00.000Z";
  await withFetch(async (url, init = {}) => {
    const href = String(url);
    calls.push({ url: href, init });
    if (href.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "synthetic-access-token" });
    if (href.endsWith("/freeBusy")) return Response.json({ calendars: { primary: { busy: [] } } });
    if (href.includes("/events/") && init.method === "GET") return Response.json({ error: { code: 404 } }, { status: 404 });
    if (href.includes("/events?") && init.method === "POST") {
      const event = JSON.parse(init.body);
      assert.equal(event.start.dateTime, start);
      assert.equal(event.end.dateTime, end);
      assert.equal(event.attendees, undefined);
      assert.equal(new URL(href).searchParams.get("sendUpdates"), "none");
      return Response.json({ ...event, status: "confirmed" });
    }
    throw new Error("unexpected_calendar_request");
  }, async () => {
    const result = await createConsultationEvent(await testEnv(), {
      enquiryId: "synthetic-enquiry-1", reference: "EWM-0012AB34CD", email: "customer@example.invalid", start, end,
    }, Date.parse("2026-10-26T23:30:00.000Z"));
    assert.equal(result.booked, true);
    assert.equal(result.already_booked, false);
    assert.equal(calls.filter(call => call.url.endsWith("/freeBusy")).length, 1);
  });
});

test("a slot that became busy is not booked and does not create an invitation", async () => {
  let eventPost = false;
  await withFetch(async (url, init = {}) => {
    const href = String(url);
    if (href.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "synthetic-access-token" });
    if (href.endsWith("/freeBusy")) return Response.json({ calendars: { primary: { busy: [{ start: "2026-10-27T22:55:00.000Z", end: "2026-10-27T23:10:00.000Z" }] } } });
    if (href.includes("/events/") && init.method === "GET") return Response.json({error:{code:404}},{status:404});
    if (href.includes("/events") && init.method === "POST") eventPost = true;
    throw new Error("unexpected_calendar_request");
  }, async () => {
    const result = await createConsultationEvent(await testEnv(), {
      enquiryId: "synthetic-enquiry-1", reference: "EWM-0012AB34CD", email: "customer@example.invalid",
      start: "2026-10-27T23:00:00.000Z", end: "2026-10-27T23:45:00.000Z",
    }, Date.parse("2026-10-26T23:30:00.000Z"));
    assert.deepEqual(result, { booked: false, reason: "slot_unavailable" });
    assert.equal(eventPost, false);
  });
});


test("CRM private owner blocks prevent consultation slot offers even with free Google Calendar", async () => {
 const now=Date.parse("2026-10-26T23:30:00.000Z");
 const privateBusy=[{starts_at:"2026-10-27T22:55:00.000Z",ends_at:"2026-10-27T23:20:00.000Z"}];
 await withFetch(async url=>{
  if(String(url).includes("oauth2.googleapis.com/token")) return Response.json({access_token:"synthetic-access-token"});
  if(String(url).endsWith("/freeBusy")) return Response.json({calendars:{primary:{busy:[]}}});
  throw Error("Unexpected external call");
 },async()=>{
  const result=await offerConsultationSlots(await testEnv(privateBusy),now);
  assert.ok(result.slots.length>0);
  assert.equal(result.slots.some(s=>s.start==="2026-10-27T23:00:00.000Z"),false);
 });
});
test("a CRM private owner block prevents a final Google booking and never sends invitations",async()=>{
 const now=Date.parse("2026-10-26T23:30:00.000Z"),calls=[];
 await withFetch(async(url,init={})=>{
  calls.push(String(url));
  if(String(url).includes("oauth2.googleapis.com/token"))return Response.json({access_token:"synthetic-access-token"});
  if(String(url).endsWith("/freeBusy"))return Response.json({calendars:{primary:{busy:[]}}});
  if(String(url).includes("/events/")&&init.method==="GET")return Response.json({error:{code:404}},{status:404});
  throw Error("Google Event API should not be called for blocked private time");
 },async()=>{
  const result=await createConsultationEvent(await testEnv([
   {starts_at:"2026-10-27T22:59:00.000Z",ends_at:"2026-10-27T23:20:00.000Z"}
  ]),{enquiryId:"synthetic-only",reference:"EWM-TEST",email:"nobody@example.invalid",
   start:"2026-10-27T23:00:00.000Z",end:"2026-10-27T23:45:00.000Z"},now);
  assert.deepEqual(result,{booked:false,reason:"slot_unavailable"});
  assert.equal(calls.filter(u=>u.includes("/events?")).length,0,"A private time block must prevent event creation");
 });
});
test("missing CRM private block read fails closed instead of offering an unsafe consultation",async()=>{
 await withFetch(async url=>{
  if(String(url).includes("oauth2.googleapis.com/token"))return Response.json({access_token:"synthetic-access-token"});
  if(String(url).endsWith("/freeBusy"))return Response.json({calendars:{primary:{busy:[]}}});
  throw Error("Unexpected external call");
 },async()=>{
  await assert.rejects(
   offerConsultationSlots(await testEnv([],true),Date.parse("2026-10-26T23:30:00.000Z")),
   /calendar_private_blocks_unavailable/
  );
 });
});
test("out-of-policy or expired appointment offers never create Google Calendar events",async()=>{
 const now=Date.parse("2026-10-26T23:30:00.000Z");
 let wrote=false;
 await withFetch(async(url,init={})=>{
  if(String(url).includes("oauth2.googleapis.com/token"))return Response.json({access_token:"synthetic-access-token"});
  if(String(url).includes("/events"))wrote=true;
  throw Error("Unexpected Google request");
 },async()=>{
  for(const [start,end] of [
   ["2026-10-27T23:00:00.000Z","2026-10-28T00:00:00.000Z"],
   ["2026-10-25T23:00:00.000Z","2026-10-25T23:45:00.000Z"]
  ]){
   const result=await createConsultationEvent(await testEnv(),{
    enquiryId:"synthetic-only",reference:"EWM-TEST",email:"nobody@example.invalid",start,end
   },now);
   assert.equal(result.booked,false);
  }
  assert.equal(wrote,false);
 });
});

test("availability requires only Calendar freebusy read scope; final booking still needs explicit write scope",async()=>{
 const readonly="https://www.googleapis.com/auth/calendar.events.freebusy";
 let created=false;
 await withFetch(async(url,init={})=>{
  if(String(url).includes("oauth2.googleapis.com/token"))return Response.json({access_token:"synthetic-access-token"});
  if(String(url).endsWith("/freeBusy"))return Response.json({calendars:{primary:{busy:[]}}});
  if(String(url).includes("/events"))created=true;
  throw Error("Unexpected request");
 },async()=>{
  const env=await testEnv([],false,readonly);
  const now=Date.parse("2026-10-26T23:30:00.000Z");
  const offered=await offerConsultationSlots(env,now);
  assert.ok(offered.slots.length>0,"Read-only account should still offer availability");
  await assert.rejects(createConsultationEvent(env,{
   enquiryId:"synthetic-only",reference:"EWM-TEST",email:"nobody@example.invalid",
   start:offered.slots[0].start,end:offered.slots[0].end
  },now),/calendar_write_scope_missing/);
  assert.equal(created,false,"No event or invitation can be created with read-only access");
 });
});

test("repeat booking reads the exact existing Google event before checking busy time, without duplicate invites",async()=>{
 const now=Date.parse("2026-10-26T23:30:00.000Z");
 const start="2026-10-27T23:00:00.000Z",end="2026-10-27T23:45:00.000Z";
 let eventsPosted=0,busyCalls=0;
 await withFetch(async(url,init={})=>{
  const path=String(url);
  if(path.includes("oauth2.googleapis.com/token"))return Response.json({access_token:"synthetic-access-token"});
  if(path.includes("/freeBusy")){busyCalls++;return Response.json({calendars:{primary:{busy:[{start,end}]}}});}
  if(path.includes("/events/")&&init.method==="GET")return Response.json({
   status:"confirmed",summary:"Energy With Mark consultation — EWM-TEST",
   start:{dateTime:start},end:{dateTime:end}
  });
  if(path.includes("/events")&&init.method==="POST")eventsPosted++;
  throw Error("Unexpected Google request");
 },async()=>{
  const result=await createConsultationEvent(await testEnv(),{
   enquiryId:"synthetic-only",reference:"EWM-TEST",email:"nobody@example.invalid",start,end
  },now);
  assert.equal(result.booked,true);
  assert.equal(result.already_booked,true);
  assert.equal(eventsPosted,0);
  assert.equal(busyCalls,0,"An existing identical booking must not be rejected as a conflicting busy period");
 });
});
test("same deterministic event id with another customer reference is never accepted",async()=>{
 const now=Date.parse("2026-10-26T23:30:00.000Z");
 const start="2026-10-27T23:00:00.000Z",end="2026-10-27T23:45:00.000Z";
 let writes=0;
 await withFetch(async(url,init={})=>{
  const path=String(url);
  if(path.includes("oauth2.googleapis.com/token"))return Response.json({access_token:"synthetic-access-token"});
  if(path.includes("/events/")&&init.method==="GET")return Response.json({
   status:"confirmed",summary:"Energy With Mark consultation — DIFFERENT-CUSTOMER",
   start:{dateTime:start},end:{dateTime:end}
  });
  if(path.includes("/events")&&init.method==="POST")writes++;
  throw Error("Unexpected Google request");
 },async()=>{
  const result=await createConsultationEvent(await testEnv(),{
   enquiryId:"synthetic-only",reference:"EWM-TEST",email:"nobody@example.invalid",start,end
  },now);
  assert.deepEqual(result,{booked:false,reason:"slot_unavailable"});
  assert.equal(writes,0);
 });
});
