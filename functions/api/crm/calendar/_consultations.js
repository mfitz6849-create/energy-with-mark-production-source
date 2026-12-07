import { getCalendarAccessToken } from "./_oauth.js";
import { listConsultationSlots, OWNER_CALENDAR_TIME_ZONE } from "../../../consultation-scheduling.ts";

const API = "https://www.googleapis.com/calendar/v3";
const WINDOW_DAYS = 21;

async function calendarRequest(url, token, init) {
  const response = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init?.headers ?? {}) },
  });
  const payload = await response.json().catch(() => null);
  return { response, payload };
}

async function busyIntervals(accessToken, start, end) {
  const { response, payload } = await calendarRequest(`${API}/freeBusy`, accessToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      timeMin: new Date(start).toISOString(),
      timeMax: new Date(end).toISOString(),
      timeZone: OWNER_CALENDAR_TIME_ZONE,
      items: [{ id: "primary" }],
    }),
  });
  const calendar = payload?.calendars?.primary;
  if (!response.ok || !calendar || (Array.isArray(calendar.errors) && calendar.errors.length)) {
    throw new Error("calendar_availability_unavailable");
  }
  return Array.isArray(calendar.busy) ? calendar.busy
    .filter(item => Number.isFinite(Date.parse(item?.start)) && Number.isFinite(Date.parse(item?.end)) && Date.parse(item.end) > Date.parse(item.start))
    .map(item => ({ start: item.start, end: item.end })) : [];
}

// CRM-only blocked periods are not always Google Calendar events.
// This is a single-owner CRM; any active private owner block is authoritative.
// Fail closed on missing schema, unavailable D1 or an incomplete result.
async function crmOwnerPrivateBusy(env, start, end) {
  if (!env?.DB?.prepare) throw new Error("calendar_private_blocks_unavailable");
  let response;
  try {
    response = await env.DB.prepare(
      "SELECT starts_at,ends_at FROM owner_unavailability_blocks WHERE status='active' AND starts_at<? AND ends_at>? ORDER BY starts_at LIMIT 101"
    ).bind(new Date(end).toISOString(), new Date(start).toISOString()).all();
  } catch {
    throw new Error("calendar_private_blocks_unavailable");
  }
  if (!response || !Array.isArray(response.results)) throw new Error("calendar_private_blocks_unavailable");
  if (response.results.length>100) throw new Error("calendar_private_blocks_truncated");
  return response.results.map(row => ({start:row.starts_at,end:row.ends_at})).filter(
    item => Number.isFinite(Date.parse(item.start))&&Number.isFinite(Date.parse(item.end))&&
      Date.parse(item.end)>Date.parse(item.start)
  );
}

export async function offerConsultationSlots(env, now = Date.now()) {
  // Reading availability does not require permission to create Calendar events.
  const { accessToken, email } = await getCalendarAccessToken(env);
  const end = now + WINDOW_DAYS * 24 * 60 * 60_000;
  const providerBusy = await busyIntervals(accessToken, now, end);
  const privateBusy = await crmOwnerPrivateBusy(env, now, end);
  return {
    calendar_email: email,
    slots: listConsultationSlots(now, [...providerBusy, ...privateBusy], 6),
    expires_at: new Date(now + 24 * 60 * 60_000).toISOString(),
  };
}

function googleEventId(enquiryId, start) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${enquiryId}\n${start}`)).then(bytes => {
    const hex = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
    return `ewm${hex}`;
  });
}

function eventMatches(event, { start, end, reference }) {
  return event?.status === "confirmed"
    && Date.parse(event?.start?.dateTime ?? "") === Date.parse(start)
    && Date.parse(event?.end?.dateTime ?? "") === Date.parse(end)
    && event?.summary === `Energy With Mark consultation — ${reference}`
    && (!Array.isArray(event?.attendees) || event.attendees.length === 0);
}

export async function createConsultationEvent(env, { enquiryId, reference, email, start, end }, now = Date.now()) {
  const { accessToken, email: calendarEmail } = await getCalendarAccessToken(env, { requireWrite: true });
  const startMs=Date.parse(start),endMs=Date.parse(end);
  if (!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs-startMs!==45*60_000||
      startMs<=now || !listConsultationSlots(now,[],63).some(slot=>slot.start===start&&slot.end===end)) {
    return {booked:false,reason:"slot_unavailable"};
  }
  // Idempotent readback must precede freeBusy: our own existing appointment
  // would otherwise make a retry appear unavailable after a DB-write failure.
  const id = await googleEventId(enquiryId, start);
  const url = `${API}/calendars/primary/events/${id}`;
  const existing = await calendarRequest(url, accessToken, { method: "GET" });
  if (existing.response.ok) {
    return eventMatches(existing.payload, { start, end, reference })
      ? { booked: true, event_id: id, calendar_email: calendarEmail, already_booked: true }
      : { booked: false, reason: "slot_unavailable" };
  }
  if (existing.response.status !== 404) throw new Error("calendar_event_lookup_failed");

  const providerBusy = await busyIntervals(accessToken, startMs, endMs);
  const privateBusy = await crmOwnerPrivateBusy(env, startMs, endMs);
  if ([...providerBusy,...privateBusy].some(interval =>
    startMs<Date.parse(interval.end)&&endMs>Date.parse(interval.start))) {
    return { booked: false, reason: "slot_unavailable" };
  }

  const created = await calendarRequest(`${API}/calendars/primary/events?sendUpdates=none`, accessToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id,
      summary: `Energy With Mark consultation — ${reference}`,
      description: `Customer consultation for enquiry ${reference}. No technical or pricing decisions are pre-approved.`,
      start: { dateTime: start, timeZone: OWNER_CALENDAR_TIME_ZONE },
      end: { dateTime: end, timeZone: OWNER_CALENDAR_TIME_ZONE },
      guestsCanModify: false,
      guestsCanInviteOthers: false,
      guestsCanSeeOtherGuests: false,
    }),
  });
  if (created.response.status === 409) {
    const retry = await calendarRequest(url, accessToken, { method: "GET" });
    return retry.response.ok && eventMatches(retry.payload, { start, end, reference })
      ? { booked: true, event_id: id, calendar_email: calendarEmail, already_booked: true }
      : { booked: false, reason: "slot_unavailable" };
  }
  if (!created.response.ok || !eventMatches(created.payload, { start, end, reference })) {
    throw new Error("calendar_event_create_failed");
  }
  return { booked: true, event_id: id, calendar_email: calendarEmail, already_booked: false };
}


export async function verifyConsultationEvent(env, {enquiryId,reference,start,end}) {
  const {accessToken,email}=await getCalendarAccessToken(env,{requireWrite:true});
  const id=await googleEventId(enquiryId,start);
  const {response,payload}=await calendarRequest(`${API}/calendars/primary/events/${id}`,accessToken,{method:"GET"});
  return {verified:response.ok && eventMatches(payload,{reference,start,end}),
    event_id:id,calendar_email:email};
}
