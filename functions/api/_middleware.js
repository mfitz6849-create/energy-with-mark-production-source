import { isProjectPreviewHost } from "../preview-d1-isolation.mjs";
import { readPreviewReadiness } from "../preview-readiness-policy.mjs";
import { previewApiAccess } from "../preview-api-policy.mjs";

// Deny all Preview API reads and writes until the DB binding is independently
// verified. This does not affect production or static website assets.
export const onRequest = async ({ request, env, next }) => {
  const url = new URL(request.url);
  if (!isProjectPreviewHost(url.hostname)) {
    // These modules require migrations 0017-0026. A later migration (0027+)
    // must NOT make these existing modules appear unavailable.
    // Check the required migration AND its main tables, never the latest name.
    // This is READ-ONLY and does not create, migrate or send anything.
    const isProduction=url.hostname.toLowerCase()==="energywithmark.com.au";
    const newSchemaRoute=/^\/api\/(?:crm\/(?:acquisition(?:-workspace)?|social-workspace|customer-relationships|owner-availability|content-calendar|today-summary)(?:\/|$)|acquisition-unsubscribe(?:\/|$)|analytics(?:\/|$))/.test(url.pathname);
    if(isProduction && newSchemaRoute) {
      try {
        const result=await env.DB.prepare(
          "SELECT "+ 
          "EXISTS(SELECT 1 FROM d1_migrations WHERE name='0026_owner_unavailability_blocks.sql') AS applied, "+
          "(SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ("+
            "'acquisition_prospects','acquisition_campaigns','acquisition_outreach_drafts',"+
            "'social_creatives','social_variants','social_batches','social_batch_items',"+
            "'customers','owner_unavailability_blocks','anonymous_analytics_daily_counts'"+
          ")) AS tables_present"
        ).first();
        // 0027 (Lark review decisions) is compatible with these features.
        // Fail closed when the required marker or any core table is missing.
        if(Number(result?.applied)!==1 || Number(result?.tables_present)!==10)
          return Response.json({error:"production_schema_upgrade_pending",message:"Business records cannot yet be checked. No messages or posts have been sent."},{
            status:503,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}
          });
      }catch{
        return Response.json({error:"production_schema_unavailable"},{
          status:503,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}
        });
      }
    }
    return next();
  }
  // Only this read-only diagnostic bypasses the Preview customer-data gate.
  if (request.method === "GET" && url.pathname === "/api/preview-readiness") return next();
  const readiness = await readPreviewReadiness(env);
  if (!readiness.ready) {
    return Response.json(
      { error: "preview_database_isolation_not_verified", message: "Preview customer APIs are disabled until the isolated D1 binding is verified." },
      { status: 503, headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex"
      } }
    );
  }
  // A ready D1 is not permission to send messages, open OAuth flows or
  // write arbitrary customer data from publicly accessible Preview URLs.
  const action = await previewApiAccess(request, env);
  if (!action.allowed) {
    return Response.json(
      { error: "preview_action_not_authorized", reason: action.reason },
      { status: 423, headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex"
      } },
    );
  }
  return next();
};
