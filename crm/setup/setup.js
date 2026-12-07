const statusNode = document.querySelector("#setup-status");
const detailNode = document.querySelector("#setup-detail");
const actionNode = document.querySelector("#setup-action");
const consentNode = document.querySelector("#setup-consent");
const runNode = document.querySelector("#setup-run");
const resultNode = document.querySelector("#setup-result");
const legacyAction = document.querySelector("#legacy-index-action");
const legacyConsent = document.querySelector("#legacy-index-consent");
const legacyRun = document.querySelector("#legacy-index-run");
const baselineAction = document.querySelector("#baseline-adoption-action");
const baselineConsent = document.querySelector("#baseline-adoption-consent");
const baselineRun = document.querySelector("#baseline-adoption-run");
const readUrl = "/api/crm/section2-schema";

async function readState() {
  actionNode.hidden = true;
  runNode.disabled = true;
  consentNode.checked = false;
  legacyAction.hidden = true;
  legacyRun.disabled = true;
  legacyConsent.checked = false;
  baselineAction.hidden = true;
  baselineConsent.checked = false;
  baselineRun.disabled = true;
  statusNode.textContent = "Checking the connected database…";
  detailNode.textContent = "";
  try {
    const response = await fetch(readUrl, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error(response.status === 401 ? "Please sign in to the owner CRM first." :
      "Database inspection is unavailable. No changes have been made.");
    const data = await response.json();
    if (data.ready === true) {
      statusNode.textContent = "Section 2 database: Ready";
      detailNode.textContent = "Approved tables, indexes, triggers, required columns and recorded migrations 0014–0016 were verified.";
    } else if (data.migration?.eligible === true) {
      statusNode.textContent = "Section 2 database: setup is available.";
      detailNode.textContent = "Verified pending migrations: " + data.migration.pending_migrations.join(", ") +
        ". Before making any changes, the system will require a recovery bookmark and enforce a transactional, recorded migration.";
      actionNode.hidden = false;
    } else if (data.legacy_baseline?.legacy_ledger_missing === true) {
      statusNode.textContent = "Existing CRM database detected; migration history is missing.";
      const audit = data.legacy_baseline;
      detailNode.textContent = "Read-only baseline audit: " + audit.matching_objects + " of " +
        audit.expected_objects + " expected original structures found. " +
        (audit.lark_0014_table_shape_matches
          ? "Lark sync table shape matches the approved migration."
          : "Lark sync table needs structural review.") +
        " No database changes are allowed until the historical schema and migration ledger are reconciled.";
      if (data.baseline_reconciliation?.eligible === true &&
          data.baseline_reconciliation?.approval_action_available === true) {
        baselineAction.hidden = false;
        detailNode.textContent +=
          " The original 33 SQL definitions passed the strict integrity audit. " +
          "An explicitly approved, recovery-gated baseline reconciliation and " +
          "assessment/proposal schema update is available below.";
      }
      if (data.legacy_index_repair?.eligible === true) {
        legacyAction.hidden = false;
        detailNode.textContent +=
          " The original Lark message table is present and exactly two approved lookup indexes are missing. " +
          "An optional, separately authorised index-only repair is available below. " +
          "The migration ledger will remain blocked for further review.";
      }
    } else {
      statusNode.textContent = "Section 2 setup needs developer attention.";
      detailNode.textContent = "Migration eligibility: " + String(data.migration?.state || "unknown") +
        ". No database change will be offered until existing schema and migration history are reconciled.";
    }
  } catch (error) {
    statusNode.textContent = error instanceof Error ? error.message : "Database inspection could not be completed.";
  }
}

consentNode.addEventListener("change", () => { runNode.disabled = !consentNode.checked; });
runNode.addEventListener("click", async () => {
  if (!consentNode.checked) return;
  runNode.disabled = true;
  resultNode.textContent = "Verifying recovery readiness and applying the approved schema…";
  try {
    const response = await fetch("/api/crm/section2-migrate", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "content-type": "application/json", "x-ewm-maintenance-intent": "section2-reviewed-additive" },
      body: JSON.stringify({ confirm: "APPLY_SECTION2_MIGRATIONS_0014_0016" })
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      throw new Error("The update was held safely: " + String(result.error || "unavailable") +
        ". No customer messages were sent.");
    }
    resultNode.textContent = "Section 2 database verification completed. " +
      (result.changed ? "Required structures were added with migration records." : "The database was already prepared.") +
      " Recovery reference and technical evidence are available in the authenticated response.";
    await readState();
  } catch (error) {
    resultNode.textContent = error instanceof Error ? error.message : "Setup stopped safely.";
    runNode.disabled = !consentNode.checked;
  }
});
void readState();

legacyConsent.addEventListener("change", () => {
  legacyRun.disabled = !legacyConsent.checked;
});

legacyRun.addEventListener("click", async () => {
  if (!legacyConsent.checked) return;
  legacyRun.disabled = true;
  resultNode.textContent = "Rechecking the legacy database before the index-only repair…";
  try {
    const response = await fetch("/api/crm/section2-restore-lark-indexes", {
      method:"POST", credentials:"same-origin", cache:"no-store",
      headers: {
        "content-type":"application/json",
        "x-ewm-maintenance-intent":"restore-lark-indexes-0011"
      },
      body: JSON.stringify({confirm:"RESTORE_ONLY_TWO_LARK_INDEXES_0011"})
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      throw new Error("Index repair was held: " + String(result.error || "unavailable") +
        ". No customer messages were sent.");
    }
    await readState();
    resultNode.textContent = "Both approved Lark lookup indexes were restored and independently checked. " +
      "No customer records were changed or messages sent. Migration history still needs separate reconciliation.";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Index repair verification did not complete.";
    // An index CREATE batch can commit before a post-write verification error.
    // Always refresh the real D1 inventory; never offer a blind retry.
    await readState();
    resultNode.textContent = message +
      " The database inventory has been rechecked; do not repeat this repair unless it remains specifically eligible.";
  }
});

baselineConsent.addEventListener("change", () => {
  baselineRun.disabled = !baselineConsent.checked;
});

baselineRun.addEventListener("click", async () => {
  if (!baselineConsent.checked) return;
  baselineRun.disabled = true;
  resultNode.textContent =
    "Rechecking existing schema, integrity, foreign keys and recovery bookmark…";
  try {
    const response = await fetch("/api/crm/section2-adopt-baseline", {
      method:"POST", credentials:"same-origin", cache:"no-store",
      headers: {
        "content-type":"application/json",
        "x-ewm-maintenance-intent":"adopt-verified-legacy-baseline-0014"
      },
      body:JSON.stringify({confirm:"ADOPT_VERIFIED_BASELINE_AND_APPLY_0015_0016"})
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      throw new Error("Reconciliation held: " + String(result.error || "unknown") +
        ". No customer messages were sent.");
    }
    await readState();
    resultNode.textContent =
      "The existing 0001–0014 schema baseline was explicitly adopted and " +
      "new assessment/proposal structures were added and audited. " +
      "This completes database preparation only; customer sales workflows still require verification." +
      (typeof result.recovery_bookmark === "string" && result.recovery_bookmark
        ? " Recovery bookmark (keep securely for D1 Time Travel): " + result.recovery_bookmark
        : " The recovery bookmark was not returned; check the signed-owner release record.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reconciliation was interrupted.";
    // Do not claim rollback after an error; a successful D1 batch may have
    // committed before a response or post-commit read failed.
    await readState();
    resultNode.textContent = message +
      " The database inventory was rechecked. Do not repeat the operation " +
      "unless the refreshed readiness page expressly offers it again.";
  }
});
