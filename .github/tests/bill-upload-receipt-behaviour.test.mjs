import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Execute the actual browser script with inert DOM and mocked upload responses.
// No network requests, customer records, or real bill files are created.
const source = readFileSync(new URL("../../bill-upload.js", import.meta.url), "utf8");
const reference = "EWM-ABCDEF1234";

async function scenario(response, expectedClass, expectedText) {
  const handlers = {};
  const button = { disabled: false };
  const selectedFile = { name: "bill.pdf", size: 1000, type: "application/pdf" };
  const fileInput = { files: [selectedFile], value: "", addEventListener() {} };
  const referenceInput = { value: reference };
  const fileHelp = { textContent: "" };
  const result = {
    className: "bill-upload-result", textContent: "", children: [],
    append(...items) { this.children.push(...items); }
  };
  const form = {
    elements: { namedItem(name) {
      return name === "files" ? fileInput : name === "reference" ? referenceInput : null;
    } },
    addEventListener(name, fn) { handlers[name] = fn; },
    querySelector() { return button; }
  };
  let requests = 0;
  const context = {
    document: {
      querySelector(selector) {
        return selector === "#bill-upload-form" ? form
          : selector === ".bill-upload-result" ? result
          : selector === "#bill-file-help" ? fileHelp : null;
      },
      createElement(tag) {
        assert.equal(tag, "a");
        return { href: "", textContent: "", addEventListener() {} };
      },
      createTextNode(value) { return value; }
    },
    FormData: class {
      constructor() { this.files = []; }
      delete(name) { assert.equal(name, "files"); }
      append(name, file) { assert.equal(name, "files"); this.files.push(file); }
    },
    URLSearchParams, location: { search: "", pathname: "/bill-upload/", hash: "" },
    sessionStorage: { getItem() { return null; }, removeItem() {}, setItem() {} },
    fetch: async (path, options) => {
      requests++;
      assert.equal(path, "/api/bill-documents");
      assert.equal(options.method, "POST");
      assert.equal(options.body.files.length, 1);
      return {
        ok: response.status === 200,
        headers: { get() { return response.contentType ?? "application/json"; } },
        json: async () => response.body
      };
    },
    console, Error
  };
  vm.runInNewContext(source, context, { filename: "bill-upload.js" });
  await handlers.submit({ preventDefault() {} });
  assert.equal(requests, 1);
  assert.equal(result.className, expectedClass);
  assert.match(result.textContent, expectedText);
  assert.equal(button.disabled, false);
}

test("server-confirmed new file is shown as saved", async () => {
  await scenario({ status: 200, body: { ok: true, reference, received: 1, duplicates_skipped: 0 } },
    "bill-upload-result success", /1 bill file saved/);
});

test("server-confirmed duplicate is not described as a newly saved file", async () => {
  await scenario({ status: 200, body: { ok: true, reference, received: 0, duplicates_skipped: 1 } },
    "bill-upload-result success", /No new files were added/);
});

test("mismatched reference or inconsistent counts cannot show success", async () => {
  for (const body of [
    { ok: true, reference: "EWM-0000000000", received: 1, duplicates_skipped: 0 },
    { ok: true, reference, received: 0, duplicates_skipped: 0 },
    { ok: true, reference, received: 1 },
    { ok: false, reference, received: 1, duplicates_skipped: 0 }
  ]) {
    await scenario({ status: 200, body }, "bill-upload-result error",
      /server did not confirm/);
  }
});

test("server errors and non-JSON responses cannot show success", async () => {
  await scenario({ status: 503, contentType: "text/html", body: null },
    "bill-upload-result error", /upload could not be confirmed/);
  await scenario({ status: 200, contentType: "text/html", body: null },
    "bill-upload-result error", /server did not confirm/);
});
