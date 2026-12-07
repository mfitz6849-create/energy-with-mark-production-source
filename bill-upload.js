const form = document.querySelector("#bill-upload-form");
const result = document.querySelector(".bill-upload-result");
const filesInput = form?.elements.namedItem("files");
const fileHelp = document.querySelector("#bill-file-help");

const maxBillFileBytes = 1_800_000;

// Decode locally, including older browsers without createImageBitmap.
// Object URLs are revoked after drawing, and no image is sent to another service.
async function openLocalBillPhoto(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width && bitmap.height)
        return { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close?.() };
      bitmap.close?.();
    } catch {}
  }
  if (typeof Image !== "function" || typeof URL.createObjectURL !== "function") return null;
  let objectUrl = "";
  try {
    objectUrl = URL.createObjectURL(file);
    const image = await new Promise((resolve, reject) => {
      const photo = new Image();
      photo.onload = () => resolve(photo);
      photo.onerror = () => reject(new Error("Photo could not be read"));
      photo.src = objectUrl;
    });
    if (image.naturalWidth && image.naturalHeight)
      return { image, width: image.naturalWidth, height: image.naturalHeight,
        close: () => URL.revokeObjectURL(objectUrl) };
  } catch {}
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  return null;
}

// Reduce large common phone photos locally. Never send an image to another service.
// Original files remain unchanged; unsupported formats keep the email fallback.
async function reduceLargeBillPhoto(file) {
  if (file.size <= maxBillFileBytes) return file;
  const photo = /^image\/(jpeg|png|webp)$/i.test(file.type) ||
    (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
  if (!photo) return null;
  let decoded;
  try {
    decoded = await openLocalBillPhoto(file);
    if (!decoded) return null;
    const canvas = document.createElement("canvas");
    const longest = Math.max(decoded.width, decoded.height);
    for (const [target, quality] of [[2600, 0.88], [2300, 0.85], [2000, 0.82], [1800, 0.80]]) {
      const scale = Math.min(1, target / longest);
      canvas.width = Math.max(1, Math.round(decoded.width * scale));
      canvas.height = Math.max(1, Math.round(decoded.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(decoded.image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size > 0 && blob.size <= maxBillFileBytes) {
        const name = (file.name.replace(/\.[^.]+$/, "") || "bill-photo") + "-upload.jpg";
        return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    decoded?.close?.();
  }
}

const privateReferenceHandoffKey = "ewm_private_reference_handoff_v1";
let initialReference = "";
try {
  initialReference = sessionStorage.getItem(privateReferenceHandoffKey) || "";
  sessionStorage.removeItem(privateReferenceHandoffKey);
} catch {}
// Accept old links without leaving a reference in the visible address bar.
const legacyReference = new URLSearchParams(location.search).get("reference");
if (legacyReference) {
  initialReference = legacyReference;
  history.replaceState(null, "", location.pathname + location.hash);
}
if (form && /^EWM-[0-9A-F]{10}$/i.test(initialReference)) {
  form.elements.namedItem("reference").value = initialReference.toUpperCase();
}
function handoffPrivateReference(link, reference) {
  if (!/^EWM-[0-9A-F]{10}$/.test(String(reference || ""))) return;
  link.addEventListener("click", () => {
    try { sessionStorage.setItem(privateReferenceHandoffKey, reference); } catch {}
  });
}

filesInput?.addEventListener("change", () => {
  const files = Array.from(filesInput.files || []);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  fileHelp.textContent = `${files.length} file${files.length === 1 ? "" : "s"} selected · ${(total / 1024 / 1024).toFixed(2)} MB total. Large JPEG, PNG and WebP photos can be reduced on this device. Other files must be 1.8 MB or smaller.`;
});

form?.addEventListener("submit", async event => {
  event.preventDefault();
  result.className = "bill-upload-result";
  result.textContent = "Preparing your bill files on this device…";
  const button = form.querySelector('button[type="submit"]');
  const files = Array.from(filesInput.files || []);
  if (!files.length || files.length > 5) {
    result.className = "bill-upload-result error";
    result.textContent = "Choose one to five bill files at a time.";
    return;
  }
  button.disabled = true;
  try {
    const prepared = [];
    let reduced = 0;
    for (const file of files) {
      const ready = await reduceLargeBillPhoto(file);
      if (!ready) throw new Error("A selected file is too large to upload. Try a clearer, smaller photo or email the original PDF, HEIC or photo to mark@energywithmark.com.au with your enquiry reference.");
      if (ready !== file) reduced++;
      prepared.push(ready);
    }
    const payload = new FormData(form);
    payload.delete("files");
    for (const file of prepared) payload.append("files", file, file.name);
    result.textContent = "Uploading your bill files securely…";
    const response = await fetch("/api/bill-documents", { method: "POST", body: payload });
    // Some edge failures return HTML or an empty body rather than JSON.
    const body = (response.headers.get("content-type") || "").toLowerCase().includes("application/json")
      ? await response.json().catch(() => null) : null;
    if (!response.ok) {
      const message = body && typeof body.error === "string" && body.error.length <= 240
        ? body.error : "The upload could not be confirmed. Please try later or email your bill to mark@energywithmark.com.au with your enquiry reference.";
      throw new Error(message);
    }
    if (!body || body.ok !== true ||
        !/^EWM-[0-9A-F]{10}$/.test(String(body.reference || "")) ||
        body.reference.toUpperCase() !== String(form.elements.namedItem("reference").value || "").trim().toUpperCase() ||
        !Number.isSafeInteger(body.received) || body.received < 0 ||
        !Number.isSafeInteger(body.duplicates_skipped) || body.duplicates_skipped < 0 ||
        body.received + body.duplicates_skipped !== prepared.length) {
      throw new Error("The server did not confirm that your bill was saved. Please check your enquiry before trying again.");
    }
    result.className = "bill-upload-result success";
    result.textContent = body.received
      ? `${body.received} bill file${body.received === 1 ? "" : "s"} saved to ${body.reference}.${body.duplicates_skipped ? ` ${body.duplicates_skipped} duplicate file${body.duplicates_skipped === 1 ? " was" : "s were"} skipped.` : ""} Mark can review the files in the owner CRM.`
      : `No new files were added. The selected file${body.duplicates_skipped === 1 ? " is" : "s are"} already saved to ${body.reference}.`;
    if (reduced) result.textContent += ` ${reduced} large photo${reduced === 1 ? " was" : "s were"} reduced in size on this device before upload.`;
    // Give the customer the next step after confirming the upload. A reference
    // alone never exposes a customer's status; the progress page requires email too.
    if (/^EWM-[0-9A-F]{10}$/.test(String(body.reference || ""))) {
      const progress = document.createElement("a");
      progress.href = "/progress/";
      handoffPrivateReference(progress, body.reference);
      progress.textContent = "Check your enquiry progress.";
      result.append(document.createTextNode(" "), progress);
    }
    form.elements.namedItem("files").value = "";
    fileHelp.textContent = "Choose up to five files. Large JPEG, PNG and WebP photos can be reduced on this device.";
  } catch (error) {
    result.className = "bill-upload-result error";
    result.textContent = error instanceof Error ? error.message : "The upload could not be saved. Email the bill with your reference in the subject.";
  } finally {
    button.disabled = false;
  }
});
