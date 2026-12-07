import { requireOwner, type Env } from "../../_auth";

const PRODUCTION_HOSTS = new Set(["energywithmark.com.au", "energy-with-mark-business.pages.dev"]);
const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

type LegacyRecord = {
  id: string;
  source_customer_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  legacy_stage: string;
  legacy_next_action: string | null;
  contact_permission_status: "unknown" | "not_recorded" | "verified";
  do_not_contact: number;
  source_system: string;
  source_record_ids_json: string;
  source_data_json: string;
  source_sha256: string;
  imported_at: string;
  updated_at: string;
};

function parseObject(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function parseArray(value: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const hostname = new URL(request.url).hostname.toLowerCase();
  if (!PRODUCTION_HOSTS.has(hostname) || !(await requireOwner(request, env))) {
    return json({ error: "Owner access required." }, 401);
  }

  try {
    const result = await env.DB.prepare(`
      SELECT id, source_customer_id, full_name, email, phone, legacy_stage, legacy_next_action,
             contact_permission_status, do_not_contact, source_system, source_record_ids_json,
             source_data_json, source_sha256, imported_at, updated_at
      FROM legacy_business_records
      ORDER BY CASE WHEN legacy_stage IN ('Proposal', 'Assessment', 'Active') THEN 0 ELSE 1 END,
               full_name COLLATE NOCASE
      LIMIT 200
    `).all<LegacyRecord>();

    const items = (result.results ?? []).map(record => {
      const sourceData = parseObject(record.source_data_json);
      return {
        id: record.id,
        source_customer_id: record.source_customer_id,
        name: record.full_name,
        email: record.email,
        phone: record.phone,
        stage: record.legacy_stage,
        legacy_next_action: record.legacy_next_action,
        contact_permission_status: record.contact_permission_status,
        do_not_contact: Number(record.do_not_contact) === 1,
        source_system: record.source_system,
        source_record_ids: parseArray(record.source_record_ids_json),
        drive_folder_id: typeof sourceData.drive_folder_id === "string" ? sourceData.drive_folder_id : null,
        sites: Array.isArray(sourceData.sites) ? sourceData.sites : [],
        leads: Array.isArray(sourceData.leads) ? sourceData.leads : [],
        assessments: Array.isArray(sourceData.assessments) ? sourceData.assessments : [],
        proposals: Array.isArray(sourceData.proposals) ? sourceData.proposals : [],
        follow_ups: Array.isArray(sourceData.follow_ups) ? sourceData.follow_ups : [],
        activity: Array.isArray(sourceData.activity) ? sourceData.activity : [],
        source_sha256: record.source_sha256,
        imported_at: record.imported_at,
      };
    });
    return json({ items, count: items.length, contact_policy: "All imported legacy records remain blocked from contact until the owner verifies a valid current permission and clears any suppression." });
  } catch (error) {
    console.error("Legacy CRM read failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "The retained legacy records could not be loaded." }, 503);
  }
};

