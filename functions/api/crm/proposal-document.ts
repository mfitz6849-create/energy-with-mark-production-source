import { requireOwner, type Env } from "../../_auth";
import { proposalReadinessHostAllowed } from "./proposal-readiness-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!proposalReadinessHostAllowed(new URL(request.url).hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }
  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!isId(id)) return json({ error: "Choose a valid proposal document." }, 400);
  try {
    const document = await env.DB.prepare("SELECT filename,sha256,byte_size,file_bytes FROM proposal_documents WHERE id=? LIMIT 1")
      .bind(id).first<{ filename: string; sha256: string; byte_size: number; file_bytes: ArrayBuffer | Uint8Array }>();
    if (!document) return json({ error: "Proposal document not found." }, 404);
    const bytes = document.file_bytes instanceof Uint8Array ? document.file_bytes : new Uint8Array(document.file_bytes);
    if (bytes.byteLength !== document.byte_size || bytes.byteLength < 1 || bytes.byteLength > 1_800_000
        || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
      return json({ error: "The stored proposal document failed integrity checks." }, 409);
    }
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const actualHash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
    if (actualHash !== document.sha256) return json({ error: "The stored proposal document failed integrity checks." }, 409);
    const filename = document.filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100) || "proposal.pdf";
    return new Response(bytes, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "content-length": String(bytes.byteLength),
      },
    });
  } catch (error) {
    console.error("Proposal document download failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Proposal document could not be checked." }, 503);
  }
};
