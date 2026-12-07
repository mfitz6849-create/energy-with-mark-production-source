import { spawnSync } from "node:child_process";

const groups = [
  ["Worker unit tests", ["--experimental-strip-types", "--test"]],
  ["Shared Lark token refresh tests", ["--test", "../../.github/tests/lark-access-token.test.mjs"]],
  ["Lark mailbox identity verification tests", ["--test", "../../.github/tests/lark-mailbox-identity.test.mjs"]],
  ["Assessment, owner access, and bill review tests", ["--test", "../../.github/tests/integration-register.test.mjs", "../../.github/tests/internal-transfer-readback.test.mjs", "../../.github/tests/internal-transfer-reconcile.test.mjs", "../../.github/tests/trusted-library-archives.test.mjs", "../../.github/tests/assessment-chatgpt-handoff.test.mjs", "../../.github/tests/proposal-owner-access-guidance.test.mjs", "../../.github/tests/bill-review.test.mjs", "../../.github/tests/bill-review-ui.test.mjs", "../../.github/tests/inbound-attachment-import.test.mjs"]],
  ["PDF text extraction tests", ["--experimental-strip-types", "--test", "../../.github/tests/bill-text-extract.test.mjs"]],
  ["CRM routes, privacy, calculations, and Calendar tests", ["--test", "../../.github/tests/functions-import-resolution.test.mjs", "../../.github/tests/site-discovery.test.mjs", "../../.github/tests/privacy-mail-disclosure.test.mjs", "../../.github/tests/health-route.test.mjs", "../../.github/tests/incentive-guidance.test.mjs", "../../.github/tests/calculator-snapshot.test.mjs", "../../.github/tests/detailed-model.test.mjs", "../../.github/tests/interval-battery-dispatch.test.mjs", "../../.github/tests/calculator-analytics-event-flow.test.mjs", "../../.github/tests/detailed-calculator-carry-forward.test.mjs", "../../.github/tests/enquiry-intake-type.test.mjs", "../../.github/tests/manychat-free-messenger-pilot.test.mjs", "../../.github/tests/crm-owner-identity.test.mjs", "../../.github/tests/smtp-imap-owner-readback.test.mjs", "../../.github/tests/calendar-oauth.test.mjs", "../../.github/tests/consultation-scheduling.test.mjs", "../../.github/tests/consultation-calendar.test.mjs", "../../.github/tests/anonymous-analytics-policy.test.mjs"]],
  ["Existing-solar estimate tests", ["--experimental-strip-types", "--experimental-loader", "../../.github/tests/detailed-estimate-loader.mjs", "--test", "../../.github/tests/detailed-estimate-existing-pv.test.mjs"]],
  ["Solar model and acquisition tests", ["--experimental-strip-types", "--test", "../../.github/tests/solar-model.test.mjs", "../../.github/tests/customer-acquisition-section.test.mjs", "../../.github/tests/acquisition-policy.test.mjs", "../../.github/tests/acquisition-sender.test.mjs"]],
  ["Social content calendar tests", ["--test", "../../.github/tests/social-schedule-private-transfer.test.mjs", "../../.github/tests/social-lifecycle-reconciliation.test.mjs", "../../.github/tests/social-execution-controller.test.mjs", "../../.github/tests/meta-caption-policy.test.mjs", "../../.github/tests/today-one-decision-queue.test.mjs", "../../.github/tests/today-social-ready-batch-navigation.test.mjs", "../../.github/tests/today-social-production-pulse.test.mjs", "../../.github/tests/finished-only-social-handoff.test.mjs", "../../.github/tests/private-media-verification.test.mjs", "../../.github/tests/private-transfer-retry.test.mjs", "../../.github/tests/social-image-review-concurrency.test.mjs", "test/content-calendar.test.mjs", "../../.github/tests/social-one-click-owner-review.test.mjs", "../../.github/tests/studio-source-catalog-transfer-snapshot.test.mjs", "../../.github/tests/social-review-batch-experience.test.mjs", "../../.github/tests/social-video-public-release.test.mjs", "../../.github/tests/social-metricool-scheduled-evidence.test.mjs", "../../.github/tests/social-workflow-progress.test.mjs", "../../.github/tests/social-publishing-route-policy.test.mjs", "../../.github/tests/social-hybrid-calendar.test.mjs", "../../.github/tests/social-production-manager.test.mjs", "../../.github/tests/social-production-manager-integration.test.mjs"]],
  ["Proposal document and lifecycle tests", ["--test", "../../test/proposal-document-policy.test.mjs", "../../test/proposal-lifecycle-policy.test.mjs", "../../.github/tests/proposal-work-handoff.test.mjs"]],
  ["Follow-up and isolated Preview tests", ["--test", "../../.github/tests/follow-up-review.test.mjs", "../../.github/tests/preview-d1-isolation.test.mjs"]],
  ["Customer intake and CRM integration tests", ["--experimental-strip-types", "--test", "../../.github/tests/public-enquiry-intake.integration.test.mjs", "../../.github/tests/bill-documents-upload.integration.test.mjs", "../../.github/tests/enquiry-status.integration.test.mjs", "../../.github/tests/solar-estimate-route.test.mjs"]],
  ["Consolidated Preview isolation and fictitious intake safety", ["--test", "../../.github/tests/preview-api-policy.test.mjs", "../../.github/tests/preview-pages-binding-gate.test.mjs", "../../.github/tests/preview-readiness-contract.test.mjs", "../../.github/tests/preview-status-screen.test.mjs", "../../.github/tests/preview-calendar-isolation.test.mjs", "../../.github/tests/worker-preview-runtime-integrity.test.mjs", "../../.github/tests/preview-stage3b-assessment.test.mjs"]],
  ["Pinned Stage 3C fictional report and review safety", ["--test", "../../.github/tests/preview-stage3c-report.test.mjs"]],
  ["Relative import validation", ["../../.github/scripts/check-relative-imports.mjs"]],
];

let failures = 0;
for (const [label, args] of groups) {
  console.log("\n=== " + label + " ===");
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.error) {
    console.error(label + " could not start:", result.error.message);
    failures += 1;
  } else if (result.status !== 0) {
    console.error(label + " failed with exit status " + result.status);
    failures += 1;
  }
}
console.log("\nExecuted " + groups.length + " test groups; " + failures + " failed.");
if (failures) process.exitCode = 1;


