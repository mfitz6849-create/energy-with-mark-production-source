import { requireOwner, type Env } from "../../../_auth";

const HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!HOSTS.has(new URL(request.url).hostname.toLowerCase()) || !(await requireOwner(request, env))) return json({ error: "Owner access required." }, 401);
  try {
    const requestedFolder = new URL(request.url).searchParams.get("folder") ?? "INBOX";
    if (requestedFolder !== "INBOX" && requestedFolder !== "SENT") return json({ error: "Choose Inbox or Sent." }, 400);
    const ready=Boolean(await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='lark_mail_review_decisions'").first());
    const query=ready
      ? `SELECT m.message_id,m.thread_id,m.subject,m.from_email,m.from_name,m.to_json,m.received_at,m.body_text,m.attachments_json,m.person_id,m.enquiry_id,m.synced_at,COALESCE(d.decision,'reopened') AS review_decision FROM lark_mail_messages m LEFT JOIN lark_mail_review_decisions d ON d.message_id=m.message_id WHERE m.folder_id=? ORDER BY m.received_at DESC,m.synced_at DESC LIMIT 20`
      : `SELECT message_id,thread_id,subject,from_email,from_name,to_json,received_at,body_text,attachments_json,person_id,enquiry_id,synced_at,'reopened' AS review_decision FROM lark_mail_messages WHERE folder_id=? ORDER BY received_at DESC,synced_at DESC LIMIT 20`;
    const result = await env.DB.prepare(query).bind(requestedFolder)
      .all<{ message_id: string; thread_id: string | null; subject: string; from_email: string; from_name: string;
        to_json: string; received_at: string | null; body_text: string; attachments_json: string;
        person_id: string | null; enquiry_id: string | null; synced_at: string }>();
    const connection = await env.DB.prepare("SELECT last_synced_at FROM lark_mail_connection WHERE id=1 LIMIT 1").first<{ last_synced_at: string | null }>();
    return json({ items: result.results ?? [], limit: 20, folder: requestedFolder, review_controls_ready: ready, last_synced_at: connection?.last_synced_at ?? null });
  } catch (error) {
    console.error("Lark inbox read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The inbox is not available until the first successful sync." }, 503);
  }
};

