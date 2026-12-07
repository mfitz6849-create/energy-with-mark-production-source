import { isOwnerApplicationHost, requireOwner, type Env } from "../../_auth";
import { isAvailabilityBlockId, validateOwnerAvailabilityBlock } from "./owner-availability-policy.mjs";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

async function authorized(request: Request, env: Env, write = false) {
  if (!isOwnerApplicationHost(new URL(request.url).hostname)) return null;
  if (write && request.headers.get("Origin") !== new URL(request.url).origin) return null;
  return requireOwner(request, env);
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const owner = await authorized(request, env);
  if (!owner) return json({ error: "Owner access required." }, 401);
  try {
    const now = new Date().toISOString();
    const result = await env.DB.prepare(`SELECT id,starts_at,ends_at,label,created_at
      FROM owner_unavailability_blocks WHERE created_by=? AND status='active' AND ends_at>=?
      ORDER BY starts_at ASC,id ASC LIMIT 100`).bind(owner.email, now).all();
    const blocks = (result.results ?? []).map((row: any) => ({
      id: row.id,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      label: row.label,
      created_at: row.created_at,
    }));
    return json({ time_zone: "Australia/Melbourne", blocks, capped: blocks.length === 100 });
  } catch {
    return json({ error: "Owner availability is unavailable until its Preview database migration is applied." }, 503);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const owner = await authorized(request, env, true);
  if (!owner) return json({ error: "Owner access or same-origin request required." }, 401);
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 4096) return json({ error: "Availability block is too large." }, 413);
  try {
    const raw = await request.text();
    if (raw.length > 4096) return json({ error: "Availability block is too large." }, 413);
    const body = JSON.parse(raw);
    const block = validateOwnerAvailabilityBlock(body);
    if ("error" in block) return json({ error: block.error }, 400);
    const createdAt = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO owner_unavailability_blocks (id,starts_at,ends_at,label,created_by,created_at)
      VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
      .bind(block.id, block.starts_at, block.ends_at, block.label, owner.email, createdAt).run();
    const saved = await env.DB.prepare(`SELECT id,starts_at,ends_at,label,created_by,created_at,status
      FROM owner_unavailability_blocks WHERE id=? LIMIT 1`).bind(block.id).first<any>();
    if (!saved || saved.created_by !== owner.email || saved.starts_at !== block.starts_at || saved.ends_at !== block.ends_at || saved.label !== block.label) {
      return json({ error: "That availability request id was already used for a different block." }, 409);
    }
    return json({ ok: true, block: { id: saved.id, starts_at: saved.starts_at, ends_at: saved.ends_at, label: saved.label, created_at: saved.created_at } }, 200);
  } catch {
    return json({ error: "Owner availability could not be saved. Confirm the Preview migration is applied." }, 503);
  }
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const owner = await authorized(request, env, true);
  if (!owner) return json({ error: "Owner access or same-origin request required." }, 401);
  const id = new URL(request.url).searchParams.get("id");
  if (!isAvailabilityBlockId(id)) return json({ error: "Choose a valid availability block." }, 400);
  try {
    const result = await env.DB.prepare(`UPDATE owner_unavailability_blocks SET status='cancelled',cancelled_at=?
      WHERE id=? AND created_by=? AND status='active'`).bind(new Date().toISOString(), id, owner.email).run();
    if (Number(result.meta?.changes ?? 0) !== 1) return json({ error: "That active availability block was not found." }, 404);
    return json({ ok: true, id, status: "cancelled" });
  } catch {
    return json({ error: "Owner availability could not be updated." }, 503);
  }
};
