const rootHost = "energy-with-mark-business.pages.dev";
const hostname = location.hostname.toLowerCase().replace(/\.$/, "");
const isPreview = hostname.endsWith("." + rootHost) && hostname !== rootHost;

const statusEl = document.querySelector("#readiness-status");
const explanationEl = document.querySelector("#readiness-explanation");
const nextEl = document.querySelector("#readiness-next");
const expectedEl = document.querySelector("#expected");
const appliedEl = document.querySelector("#applied");
const httpEl = document.querySelector("#http-status");
const recheck = document.querySelector("#recheck");

const states = {
  preview_configuration_not_verified: [
    "Preview settings not yet verified",
    "The isolated Preview-only database setting has not been confirmed.",
    "In the authorised Cloudflare account, inspect the Pages Preview DB binding and variable. Do not create a marker or apply migrations to an unverified database.",
  ],
  preview_database_identity_not_verified: [
    "Preview database identity not verified",
    "The Preview-only marker was not found or could not be read from the database actually connected to this Preview.",
    "Verify that the DB binding is the isolated Preview database before inspecting or creating its identity marker. Never add the marker to Production.",
  ],
  migration_history_unavailable: [
    "Migration history unavailable",
    "The isolated database identity was recognised, but its migration history could not be read.",
    "Inspect only the isolated Preview migration ledger and database availability in Cloudflare.",
  ],
  preview_migrations_not_ready: [
    "Preview migrations incomplete",
    "The recorded migration sequence does not exactly match the consolidated application's 26 reviewed source migrations.",
    "Review the isolated Preview migration history. Do not apply or repair migrations automatically, and do not touch the Production database.",
  ],
  preview_schema_incomplete: [
    "Required Preview tables or index missing",
    "Some essential CRM schema objects are not present even though the migration history appears complete.",
    "Investigate the isolated Preview schema and migration history before using any customer workflow.",
  ],
  preview_schema_unavailable: [
    "Preview schema cannot be verified",
    "A required read-only schema check could not complete.",
    "Review the isolated D1 binding, schema health and Cloudflare Functions logs.",
  ],
  ready_for_isolated_testing: [
    "Database structurally ready for testing",
    "The isolated Preview marker, 26 migration records and essential CRM schema passed the read-only checks.",
    "Proceed only with fictional test customers after verifying owner authentication and ensuring outbound email and booking actions remain disabled.",
  ],
};

function render(label, explanation, next, http = "Not checked", expected = null, applied = null) {
  statusEl.textContent = label;
  explanationEl.textContent = explanation;
  nextEl.textContent = next;
  httpEl.textContent = String(http);
  expectedEl.textContent = Number.isInteger(expected) ? String(expected) : "Not verified";
  appliedEl.textContent = Number.isInteger(applied) ? String(applied) : "Not verified";
}

async function checkReadiness() {
  recheck.disabled = true;
  if (!isPreview) {
    render("Not a branch Preview",
      "This diagnostic is valid only for the isolated Cloudflare Pages branch Preview.",
      "Do not use this page as proof of Production readiness.");
    recheck.disabled = false;
    return;
  }
  render("Checking Preview database…",
    "Only the approved, read-only Preview diagnostic is being queried.",
    "No customer records or database changes are requested.");
  try {
    const response = await fetch("/api/preview-readiness", {
      method: "GET", credentials: "same-origin",
      cache: "no-store", headers: { accept: "application/json" },
    });
    const data = await response.json();
    const state = typeof data?.status === "string" ? data.status : "";
    const info = states[state] || [
      "Preview result unavailable",
      "The diagnostic did not return a recognised readiness status.",
      "Check Cloudflare Preview Functions and authorised owner access before attempting a customer test.",
    ];
    // Do not interpret a successful HTTP response alone as verified isolation.
    const consistent = state === "ready_for_isolated_testing"
      ? response.ok && data.ready === true && data.expected_migrations === 26 && data.applied_migrations === 26
      : !response.ok && data.ready === false;
    render(consistent ? info[0] : "Preview verification inconsistent",
      consistent ? info[1] : "The HTTP result and recorded database state disagree. No test is authorised.",
      consistent ? info[2] : "Investigate the Preview response; do not bypass database isolation.",
      response.status,
      data?.expected_migrations, data?.applied_migrations);
  } catch {
    render("Preview diagnostic unreachable",
      "The protected API endpoint or network connection did not return a valid diagnostic.",
      "Inspect the Cloudflare Preview deployment and owner access. Do not bypass the isolation check.");
  } finally {
    recheck.disabled = false;
  }
}

recheck?.addEventListener("click", () => { void checkReadiness(); });
if (statusEl && explanationEl && nextEl && expectedEl && appliedEl && httpEl && recheck) {
  void checkReadiness();
}
