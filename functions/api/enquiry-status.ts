import type { Env } from "../_auth";
import { offerConsultationSlots, createConsultationEvent } from "./crm/calendar/_consultations.js";
import { validateConsultationSlot, OWNER_CALENDAR_TIME_ZONE, type ConsultationSlot } from "../consultation-scheduling.ts";

const json = (data: unknown, status = 200) => Response.json(data, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

const progress = {
  bill_needed: {
    label: "Enquiry received — bill still needed",
    detail: "Your enquiry is saved. A recent electricity bill is needed before a bill-backed assessment can begin.",
  },
  bill_received_processing: {
    label: "Bill received — preparing for review",
    detail: "The bill has been received and is being prepared for review. Mark has not yet confirmed the figures.",
  },
  missing_pages: {
    label: "More bill pages or details are needed",
    detail: "Please reply to Mark’s email with the enquiry reference and the requested pages or details.",
  },
  identity_or_technical_issue: {
    label: "A detail needs checking",
    detail: "Mark needs to check a contact, identity or technical detail before this request can progress. Please contact Mark and include the reference.",
  },
  assessment_preparing: {
    label: "Assessment preparation in progress",
    detail: "The supplied information is being prepared for review. No completion time is promised.",
  },
  awaiting_owner_review: {
    label: "Awaiting Mark’s review",
    detail: "The assessment is awaiting Mark’s review. It has not been approved or sent yet.",
  },
} as const;

type ProgressKey = keyof typeof progress;
type StatusRow = {
  id: string;
  opportunity_id: string;
  person_id: string;
  customer_progress: string;
  contact_preference: string;
  phone: string | null;
  do_not_contact: number;
  identity_review_required: number;
  stage: string;
  updated_at: string;
  discussion_choice_details: string | null;
  slot_offer_details: string | null;
  booking_details: string | null;
};
type DiscussionChoiceDetails = {
  preference?: unknown;
  recorded_at?: unknown;
};

type SlotOfferDetails = { slots?: unknown; expires_at?: unknown };
type BookingDetails = { state?: unknown; slot?: unknown; confirmed_at?: unknown; event_id?: unknown; request_id?: unknown };

function parseSlotOffer(value: string | null): { slots: ConsultationSlot[]; expires_at: string } | null {
  if (!value) return null;
  try {
    const details = JSON.parse(value) as SlotOfferDetails;
    if (typeof details.expires_at !== "string" || Date.parse(details.expires_at) <= Date.now() || !Array.isArray(details.slots)) return null;
    const slots = details.slots.map(validateConsultationSlot).filter((slot): slot is ConsultationSlot => Boolean(slot));
    if (!slots.length) return null;
    return { slots, expires_at: details.expires_at };
  } catch { return null; }
}

function parseBooking(value: string | null): { slot: ConsultationSlot; confirmed_at: string } | null {
  if (!value) return null;
  try {
    const details = JSON.parse(value) as BookingDetails;
    const slot = validateConsultationSlot(details.slot);
    if (details.state !== "confirmed" || !slot || typeof details.confirmed_at !== "string" || !Number.isFinite(Date.parse(details.confirmed_at))) return null;
    return { slot, confirmed_at: details.confirmed_at };
  } catch { return null; }
}

function safeCalendarError(error: unknown): string | null {
  const code = error instanceof Error ? error.message : "";
  return ["calendar_not_configured", "calendar_not_connected", "calendar_owner_mismatch", "calendar_read_scope_missing", "calendar_write_scope_missing", "reauthorization_required", "calendar_availability_unavailable", "calendar_event_lookup_failed", "calendar_event_create_failed", "calendar_refresh_failed"].includes(code) ? code : null;
}

function publicBooking(booking: { slot: ConsultationSlot; confirmed_at: string } | null) {
  return booking ? { confirmed: true, start: booking.slot.start, end: booking.slot.end, time_zone: booking.slot.time_zone, confirmed_at: booking.confirmed_at } : null;
}

function consultationFallback(): { slots: ConsultationSlot[]; booking: null; scheduling_available: boolean; slots_expires_at?: string } {
  return { slots: [], booking: null, scheduling_available: false };
}

function parseDiscussionChoice(value: string | null): { preference: "phone" | "email"; recorded_at: string | null } | null {
  if (!value) return null;
  try {
    const details = JSON.parse(value) as DiscussionChoiceDetails;
    if (details.preference !== "phone" && details.preference !== "email") return null;
    return {
      preference: details.preference,
      recorded_at: typeof details.recorded_at === "string" ? details.recorded_at : null,
    };
  } catch {
    return null;
  }
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const phone = value.trim();
  const digits = phone.replace(/\D/g, "");
  return phone.length <= 40 && /^[+0-9(). -]+$/.test(phone) && digits.length >= 8 && digits.length <= 15
    ? phone
    : null;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Same-origin request required." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return json({ error: "JSON request required." }, 415);

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2048) return json({ error: "Check the reference and email address." }, 400);
    let body: { reference?: unknown; email?: unknown; discussion_preference?: unknown; phone?: unknown; request_id?: unknown; booking_slot_id?: unknown; booking_request_id?: unknown };
    try { body = JSON.parse(raw) as typeof body; } catch { return json({ error: "Check the reference and email address." }, 400); }

    const reference = typeof body.reference === "string" ? body.reference.trim().toUpperCase() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^EWM-[0-9A-F]{10}$/.test(reference) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "We could not match that reference and email. Check both details and try again." }, 404);
    }

    const row = await env.DB.prepare(
      "SELECT e.id, e.opportunity_id, e.person_id, e.customer_progress, e.contact_preference, e.phone, " +
      "e.identity_review_required, p.do_not_contact, o.stage, " +
      "COALESCE((SELECT MAX(a.occurred_at) FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type='assessment_sent'), " +
      "e.customer_progress_updated_at, e.created_at) AS updated_at, " +
      "(SELECT a.details_json FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type='customer_discussion_choice' " +
      "ORDER BY a.occurred_at DESC LIMIT 1) AS discussion_choice_details, " +
      "(SELECT a.details_json FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type='consultation_slots_offered' " +
      "ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1) AS slot_offer_details, " +
      "(SELECT a.details_json FROM activity_events a WHERE a.enquiry_id=e.id AND a.event_type IN ('consultation_booking_pending','consultation_booking_confirmed','consultation_booking_failed') " +
      "ORDER BY a.occurred_at DESC, a.id DESC LIMIT 1) AS booking_details " +
      "FROM enquiries e JOIN people p ON p.id=e.person_id JOIN opportunities o ON o.id=e.opportunity_id " +
      "WHERE upper(e.reference)=? AND lower(e.email)=? LIMIT 1",
    ).bind(reference, email).first<StatusRow>();

    if (!row || !(row.customer_progress in progress)) {
      return json({ error: "We could not match that reference and email. Check both details and try again." }, 404);
    }

    if (body.booking_slot_id !== undefined) {
      const slotId = typeof body.booking_slot_id === "string" ? body.booking_slot_id : "";
      const bookingRequestId = typeof body.booking_request_id === "string" ? body.booking_request_id.toLowerCase() : "";
      if (!slotId || slotId.length > 40 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(bookingRequestId)) {
        return json({ error: "Choose one of the listed appointment times and try again." }, 400);
      }
      if (row.stage !== "assessment_sent" || Number(row.do_not_contact) === 1 || Number(row.identity_review_required) === 1) {
        return json({ error: "Mark needs to review the enquiry before an appointment can be booked." }, 409);
      }
      const choice = parseDiscussionChoice(row.discussion_choice_details);
      if (choice?.preference !== "phone") return json({ error: "Choose a phone consultation before booking a time." }, 409);
      const reservationId = `consultation-booking:${row.id}`;
      let reservation = await env.DB.prepare("SELECT event_type, details_json FROM activity_events WHERE id=? AND enquiry_id=? LIMIT 1")
        .bind(reservationId, row.id).first<{ event_type: string; details_json: string | null }>();
      const existingBooking = parseBooking(reservation?.details_json ?? null);
      if (reservation?.event_type === "consultation_booking_confirmed" && existingBooking) {
        return json({ ok: true, booking: publicBooking(existingBooking), already_booked: true }, 200);
      }
      if (reservation?.event_type === "consultation_booking_pending") return json({ error: "Your appointment selection is being confirmed. Please check progress again shortly." }, 409);
      const offer = parseSlotOffer(row.slot_offer_details);
      const slot = offer?.slots.find(candidate => candidate.slot_id === slotId);
      if (!slot) return json({ error: "That appointment option has expired. Check progress again for current times." }, 409);

      const pendingDetails = JSON.stringify({ state: "pending", request_id: bookingRequestId, slot, started_at: new Date().toISOString() });
      if (!reservation) {
        await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'consultation_booking_pending','Customer selected a phone consultation time',?,?)")
          .bind(reservationId, row.id, row.opportunity_id, pendingDetails, new Date().toISOString()).run();
      } else {
        await env.DB.prepare("UPDATE activity_events SET event_type='consultation_booking_pending', details_json=?, occurred_at=? WHERE id=? AND enquiry_id=? AND event_type='consultation_booking_failed'")
          .bind(pendingDetails, new Date().toISOString(), reservationId, row.id).run();
      }
      reservation = await env.DB.prepare("SELECT event_type, details_json FROM activity_events WHERE id=? AND enquiry_id=? LIMIT 1")
        .bind(reservationId, row.id).first<{ event_type: string; details_json: string | null }>();
      if (reservation?.event_type === "consultation_booking_confirmed") {
        const confirmed = parseBooking(reservation.details_json);
        return confirmed ? json({ ok: true, booking: publicBooking(confirmed), already_booked: true }, 200) : json({ error: "The booking record needs owner review." }, 409);
      }
      let currentReservation: BookingDetails | null = null;
      try { currentReservation = reservation?.details_json ? JSON.parse(reservation.details_json) as BookingDetails : null; } catch { currentReservation = null; }
      if (reservation?.event_type !== "consultation_booking_pending" || currentReservation?.request_id !== bookingRequestId || JSON.stringify(currentReservation.slot) !== JSON.stringify(slot)) {
        return json({ error: "Another appointment selection is being processed. Check progress again shortly." }, 409);
      }

      try {
        const result = await createConsultationEvent(env, {
          enquiryId: row.id,
          reference,
          email,
          start: slot.start,
          end: slot.end,
        });
        if (!result.booked) {
          await env.DB.prepare("UPDATE activity_events SET event_type='consultation_booking_failed', details_json=?, occurred_at=? WHERE id=? AND event_type='consultation_booking_pending'")
            .bind(JSON.stringify({ state: "slot_unavailable", slot, failed_at: new Date().toISOString() }), new Date().toISOString(), reservationId).run();
          return json({ error: "That time has just become unavailable. Check progress again for another option." }, 409);
        }
        const confirmedAt = new Date().toISOString();
        const confirmedDetails = JSON.stringify({ state: "confirmed", slot, confirmed_at: confirmedAt, event_id: result.event_id });
        await env.DB.batch([
          env.DB.prepare("UPDATE activity_events SET event_type='consultation_booking_confirmed', summary='Customer confirmed a phone consultation appointment', details_json=?, occurred_at=? WHERE id=? AND event_type='consultation_booking_pending'")
            .bind(confirmedDetails, confirmedAt, reservationId),
          env.DB.prepare("UPDATE opportunities SET next_action='Prepare for confirmed customer consultation', next_action_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
            .bind(slot.start, row.opportunity_id),
        ]);
        return json({ ok: true, booking: publicBooking({ slot, confirmed_at: confirmedAt }), already_booked: result.already_booked }, 200);
      } catch (error) {
        await env.DB.prepare("UPDATE activity_events SET event_type='consultation_booking_failed', details_json=?, occurred_at=? WHERE id=? AND event_type='consultation_booking_pending'")
          .bind(JSON.stringify({ state: "confirmation_unavailable", slot, failed_at: new Date().toISOString() }), new Date().toISOString(), reservationId).run();
        const code = safeCalendarError(error);
        console.error("Customer appointment confirmation failed", code ?? "calendar_error");
        return json({ error: "The calendar could not confirm this time. No appointment was confirmed; Mark will arrange the next step." }, 503);
      }
    }

    const choiceValue = body.discussion_preference;
    if (choiceValue !== undefined) {
      if (choiceValue !== "phone" && choiceValue !== "email") {
        return json({ error: "Choose either a phone consultation or an email discussion." }, 400);
      }
      const requestId = typeof body.request_id === "string" ? body.request_id.toLowerCase() : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId)) {
        return json({ error: "Refresh the page and submit your discussion choice again." }, 400);
      }
      const eventId = "customer-discussion:" + requestId;
      const previousRequest = await env.DB.prepare(
        "SELECT details_json, occurred_at FROM activity_events WHERE id=? AND enquiry_id=? LIMIT 1",
      ).bind(eventId, row.id).first<{ details_json: string | null; occurred_at: string }>();
      if (previousRequest) {
        const prior = parseDiscussionChoice(previousRequest.details_json);
        if (!prior || prior.preference !== choiceValue) {
          return json({ error: "This request identifier was already used for a different choice. Refresh the page and try again." }, 409);
        }
        const offer = parseSlotOffer(row.slot_offer_details);
        const booking = parseBooking(row.booking_details);
        return json({
          ok: true,
          discussion_preference: prior.preference,
          recorded_at: prior.recorded_at ?? previousRequest.occurred_at,
          already_recorded: true,
          ...(!booking && prior.preference === "phone" && offer ? { slots: offer.slots, slots_expires_at: offer.expires_at } : {}),
          booking: publicBooking(booking),
        }, 200);
      }
      if (row.stage !== "assessment_sent") {
        return json({ error: "A discussion choice is available after Mark has sent your assessment." }, 409);
      }
      if (Number(row.do_not_contact) === 1 || Number(row.identity_review_required) === 1) {
        return json({ error: "Mark needs to review the contact details before a discussion choice can be recorded. No contact was started." }, 409);
      }

      const suppliedPhone = body.phone === undefined || body.phone === null || body.phone === "" ? null : normalizePhone(body.phone);
      if (body.phone !== undefined && body.phone !== null && body.phone !== "" && !suppliedPhone) {
        return json({ error: "Enter a phone number using 8–15 digits, with spaces or + allowed." }, 400);
      }
      const phone = suppliedPhone ?? row.phone;
      if (choiceValue === "phone" && !phone) {
        return json({ error: "Add a phone number so Mark can arrange your requested phone consultation." }, 400);
      }

      const recordedAt = new Date().toISOString();
      const nextAction = choiceValue === "phone"
        ? "Arrange customer phone consultation"
        : "Continue requested customer email discussion";
      const details = JSON.stringify({
        source: "customer_progress_page",
        preference: choiceValue,
        recorded_at: recordedAt,
        next_action: nextAction,
        phone_provided: Boolean(suppliedPhone),
      });
      const statements: D1PreparedStatement[] = [
        env.DB.prepare("UPDATE opportunities SET next_action=?, next_action_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(nextAction, recordedAt, row.opportunity_id),
        env.DB.prepare(
          "INSERT OR IGNORE INTO activity_events " +
          "(id, enquiry_id, opportunity_id, event_type, summary, details_json, occurred_at) " +
          "SELECT ?, e.id, o.id, 'customer_discussion_choice', ?, ?, ? " +
          "FROM enquiries e JOIN opportunities o ON o.id=e.opportunity_id WHERE e.id=?",
        ).bind(
          eventId,
          choiceValue === "phone" ? "Customer requested a phone consultation after assessment" : "Customer requested an email discussion after assessment",
          details,
          recordedAt,
          row.id,
        ),
      ];
      if (suppliedPhone) {
        statements.push(
          env.DB.prepare("UPDATE enquiries SET phone=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(suppliedPhone, row.id),
          env.DB.prepare("UPDATE people SET phone=? WHERE id=?").bind(suppliedPhone, row.person_id),
        );
      }
      await env.DB.batch(statements);
      let consultation: { slots: ConsultationSlot[]; booking: ReturnType<typeof publicBooking>; scheduling_available: boolean; slots_expires_at?: string } = consultationFallback();
      if (choiceValue === "phone") {
        try {
          const offered = await offerConsultationSlots(env);
          if (offered.slots.length) {
            const offerDetails = JSON.stringify({ source: "customer_progress_page", slots: offered.slots, expires_at: offered.expires_at, time_zone: OWNER_CALENDAR_TIME_ZONE });
            const offerId = `consultation-slots:${requestId}`;
            await env.DB.prepare("INSERT OR IGNORE INTO activity_events (id,enquiry_id,opportunity_id,event_type,summary,details_json,occurred_at) VALUES (?,?,?,'consultation_slots_offered','Live phone consultation times offered',?,?)")
              .bind(offerId, row.id, row.opportunity_id, offerDetails, recordedAt).run();
            consultation = { slots: offered.slots, booking: null, scheduling_available: true, slots_expires_at: offered.expires_at };
          }
        } catch (error) {
          const code = safeCalendarError(error);
          console.error("Customer appointment options unavailable", code ?? "calendar_error");
        }
      }
      return json({ ok: true, discussion_preference: choiceValue, recorded_at: recordedAt, already_recorded: false, ...consultation }, 200);
    }

    const state = progress[row.customer_progress as ProgressKey];
    const assessmentSent = row.stage === "assessment_sent";
    const contactBlocked = Number(row.do_not_contact) === 1 || Number(row.identity_review_required) === 1;
    const choice = parseDiscussionChoice(row.discussion_choice_details);
    const offer = choice?.preference === "phone" ? parseSlotOffer(row.slot_offer_details) : null;
    const booking = parseBooking(row.booking_details);
    return json({
      ok: true,
      status: assessmentSent ? "Assessment sent — choose your next discussion" : state.label,
      detail: assessmentSent
        ? contactBlocked
          ? "Mark has sent your assessment. The assessment carries no obligation to proceed. Mark needs to review the recorded contact details before a discussion request can be started."
          : booking
            ? "Mark has sent your assessment. Your requested phone consultation is booked at the confirmed time below."
            : offer
              ? "Mark has sent your assessment. Choose one of the available phone consultation times below to confirm an appointment."
              : "Mark has sent your assessment. It carries no obligation to proceed. You can choose a phone consultation or an email discussion; Mark will arrange the next step."
        : state.detail,
      updated_at: row.updated_at,
      discussion_choice_available: assessmentSent && !contactBlocked,
      discussion_preference: choice?.preference ?? null,
      phone_on_file: Boolean(row.phone),
      discussion_preference_recorded_at: choice?.recorded_at ?? null,
      consultation_slots: offer?.slots ?? [],
      consultation_slots_expires_at: offer?.expires_at ?? null,
      booking: publicBooking(booking),
    }, 200);
  } catch (error) {
    console.error("Customer progress request failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Progress is temporarily unavailable. Please email Mark with your reference." }, 503);
  }
};

