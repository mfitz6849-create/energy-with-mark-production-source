const progressForm = document.querySelector("#progress-form");
const progressResult = document.querySelector("#progress-result");
const referenceInput = progressForm?.elements.namedItem("reference");

const privateReferenceHandoffKey = "ewm_private_reference_handoff_v1";
let initialReference = "";
try {
  initialReference = sessionStorage.getItem(privateReferenceHandoffKey) || "";
  sessionStorage.removeItem(privateReferenceHandoffKey);
} catch {}
// Support older links while immediately clearing their query from browser history.
// New customer links never put enquiry references in URLs.
const legacyReference = new URLSearchParams(location.search).get("reference");
if (legacyReference) {
  initialReference = legacyReference;
  history.replaceState(null, "", location.pathname + location.hash);
}
if (/^EWM-[0-9A-F]{10}$/i.test(initialReference) && referenceInput) {
  referenceInput.value = initialReference.toUpperCase();
}
function handoffPrivateReference(link, reference) {
  if (!/^EWM-[0-9A-F]{10}$/.test(reference)) return;
  link.addEventListener("click", () => {
    try { sessionStorage.setItem(privateReferenceHandoffKey, reference); } catch {}
  });
}

function addDiscussionChoice(target, state, reference, email) {
  if (state.booking?.confirmed) {
    const confirmation = document.createElement("p");
    confirmation.className = "discussion-confirmation";
    confirmation.textContent = `Your phone consultation is confirmed for ${new Date(state.booking.start).toLocaleString("en-AU", { timeZone: state.booking.time_zone, dateStyle: "full", timeStyle: "short" })} (${state.booking.time_zone}).`;
    target.append(confirmation);
    return;
  }
  if (!state.discussion_choice_available) {
    return;
  }

  const section = document.createElement("section");
  section.className = "discussion-choice";
  section.setAttribute("aria-labelledby", "discussion-choice-title");

  const heading = document.createElement("h2");
  heading.id = "discussion-choice-title";
  heading.textContent = "Choose your next discussion";
  const explanation = document.createElement("p");
  explanation.textContent = "Would you prefer a phone consultation or an email discussion? Choosing a time below will create a calendar appointment and send you a calendar invitation. There is no obligation to proceed.";
  const current = document.createElement("p");
  current.className = "discussion-current";
  const options = document.createElement("div");
  options.className = "discussion-options";
  const phoneChoice = document.createElement("button");
  phoneChoice.type = "button";
  phoneChoice.textContent = "Phone consultation";
  const emailChoice = document.createElement("button");
  emailChoice.type = "button";
  emailChoice.textContent = "Email discussion";
  const phoneLabel = document.createElement("label");
  phoneLabel.hidden = true;
  phoneLabel.textContent = "Phone number for the call (if you have not already provided it)";
  const phoneInput = document.createElement("input");
  phoneInput.type = "tel";
  phoneInput.name = "discussion_phone";
  phoneInput.autocomplete = "tel";
  phoneInput.maxLength = 40;
  phoneInput.placeholder = "+61 4xx xxx xxx";
  phoneLabel.append(phoneInput);
  const save = document.createElement("button");
  save.type = "button";
  save.className = "button discussion-save";
  save.textContent = "Save my choice";
  const message = document.createElement("p");
  message.className = "discussion-message";
  message.setAttribute("aria-live", "polite");
  const appointmentTimes = document.createElement("div");
  appointmentTimes.className = "consultation-slots";
  appointmentTimes.setAttribute("aria-label", "Available phone consultation times");
  options.append(phoneChoice, emailChoice);
  section.append(heading, explanation, current, options, phoneLabel, save, message, appointmentTimes);

  let selected = state.discussion_preference === "phone" || state.discussion_preference === "email"
    ? state.discussion_preference : null;
  let requestId = null;
  const updateChoices = () => {
    phoneChoice.setAttribute("aria-pressed", String(selected === "phone"));
    emailChoice.setAttribute("aria-pressed", String(selected === "email"));
    phoneLabel.hidden = selected !== "phone";
    current.textContent = state.discussion_preference
      ? `Your recorded preference is ${state.discussion_preference === "phone" ? "phone consultation" : "email discussion"}.`
      : "You have not chosen a discussion method yet.";
  };
  function renderSlots(slots) {
    appointmentTimes.replaceChildren();
    if (!Array.isArray(slots) || !slots.length) return;
    const intro = document.createElement("p");
    intro.textContent = "Choose a real available time. Times are shown in Melbourne and your browser’s local time where they differ.";
    appointmentTimes.append(intro);
    for (const slot of slots) {
      const start = new Date(slot.start);
      if (Number.isNaN(start.getTime())) continue;
      const local = start.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
      const melbourne = start.toLocaleString("en-AU", { timeZone: slot.time_zone, dateStyle: "full", timeStyle: "short" });
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button consultation-book";
      button.textContent = `Confirm and book ${melbourne}${local === melbourne ? ` (${slot.time_zone})` : ` Melbourne time · ${local} your time`}`;
      button.addEventListener("click", async () => {
        button.disabled = true;
        message.textContent = "Checking availability and confirming your appointment…";
        const bookingRequestId = crypto.randomUUID();
        try {
          const response = await fetch("/api/enquiry-status", {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify({ reference, email, booking_slot_id: slot.slot_id, booking_request_id: bookingRequestId }),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error || "The appointment could not be confirmed.");
          state.booking = body.booking;
          appointmentTimes.replaceChildren();
          message.textContent = `Your appointment is confirmed for ${new Date(body.booking.start).toLocaleString("en-AU", { timeZone: body.booking.time_zone, dateStyle: "full", timeStyle: "short" })} (${body.booking.time_zone}). A calendar invitation has been sent to your email.`;
          current.textContent = "Your phone consultation is booked.";
          phoneChoice.disabled = true;
          emailChoice.disabled = true;
          save.disabled = true;
          save.hidden = true;
        } catch (error) {
          message.textContent = error instanceof Error ? error.message : "The appointment could not be confirmed. Please check progress again.";
          button.disabled = false;
        }
      });
      appointmentTimes.append(button);
    }
  }
  renderSlots(state.consultation_slots);
  phoneChoice.addEventListener("click", () => { selected = "phone"; requestId = null; message.textContent = ""; updateChoices(); });
  emailChoice.addEventListener("click", () => { selected = "email"; requestId = null; message.textContent = ""; updateChoices(); });
  phoneInput.addEventListener("input", () => { requestId = null; });
  save.addEventListener("click", async () => {
    if (!selected) {
      message.textContent = "Choose phone consultation or email discussion first.";
      return;
    }
    if (selected === "phone" && !phoneInput.value.trim() && !state.phone_on_file) {
      message.textContent = "Add a phone number so Mark can arrange the phone consultation.";
      phoneInput.focus();
      return;
    }
    save.disabled = true;
    message.textContent = "Saving your choice…";
    const values = new FormData(progressForm);
    requestId ||= crypto.randomUUID();
    const payload = {
      reference,
      email,
      discussion_preference: selected,
      request_id: requestId,
    };
    if (phoneInput.value.trim()) payload.phone = phoneInput.value.trim();
    try {
      const response = await fetch("/api/enquiry-status", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Your choice could not be saved.");
      state.discussion_preference = body.discussion_preference;
      state.consultation_slots = body.slots || [];
      renderSlots(state.consultation_slots);
      current.textContent = `Your recorded preference is ${body.discussion_preference === "phone" ? "phone consultation" : "email discussion"}.`;
      message.textContent = body.slots?.length
        ? "Your preference was recorded. No appointment is booked until you confirm one of the times above."
        : "Your preference was recorded. Mark will review it and arrange the next step. No appointment has been booked and no email has been sent.";
      requestId = null;
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : "Your choice could not be saved. Please email Mark with your reference.";
    } finally {
      save.disabled = false;
    }
  });

  updateChoices();
  target.append(section);
}

progressForm?.addEventListener("submit", async event => {
  event.preventDefault();
  progressResult.hidden = false;
  progressResult.className = "progress-result";
  progressResult.textContent = "Checking your enquiry…";
  const form = new FormData(progressForm);
  const reference = String(form.get("reference") || "").trim().toUpperCase();
  const email = String(form.get("email") || "").trim();
  try {
    const response = await fetch("/api/enquiry-status", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ reference, email }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Progress could not be loaded.");
    const updated = new Date(body.updated_at);
    const when = Number.isNaN(updated.getTime()) ? "" : ` Updated ${updated.toLocaleString("en-AU")}.`;
    const heading = document.createElement("strong");
    heading.textContent = body.status;
    const detail = document.createElement("span");
    detail.textContent = `${body.detail}${when}`;
    const upload = document.createElement("a");
    upload.className = "progress-upload";
    upload.href = "/bill-upload/";
    handoffPrivateReference(upload, reference);
    upload.textContent = "Upload bill pages securely";
    progressResult.replaceChildren(heading, detail, upload);
    addDiscussionChoice(progressResult, body, reference, email);
  } catch (error) {
    progressResult.className = "progress-result error";
    progressResult.textContent = error instanceof Error ? error.message : "Progress could not be loaded. Please email Mark with your reference.";
  }
});

document.querySelector("#year").textContent = new Date().getFullYear();

