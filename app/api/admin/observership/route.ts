import { apiError, canAnswerQuestions, resolveAdminIdentity } from "../../../lib/admin-server";
import { observershipEnabled } from "../../../lib/observership-server";
import { getSupabaseServerClient } from "../../../../lib/supabase/server";

/**
 * /api/admin/observership — every observership application, read-only, for
 * Admin → Inbox. Same access rule as MDT inquiries and patient questions: the
 * Owner and Contributors. Decisions (interview, offer, certificate) stay in the
 * admissions workspace at /{locale}/observership/supervisor.
 */

const PRIVATE = { "cache-control": "private, no-store", "x-robots-tag": "noindex" };
const LIST_LIMIT = 500;
const COLUMNS = "id,locale,email,applicant,status,interview,offer,cleared_at,completion,created_at,updated_at,awards:observership_certificates(id,code,issued_at,revoked_at)";
const MIGRATION_HINT = "The observership tables are not in the database yet. Apply the three observership migrations, then reload.";

function missingTable(message: string | undefined) {
  return Boolean(message) && /observership_/.test(message!) && /does not exist|find the table|schema cache/i.test(message!);
}

export async function GET(request: Request) {
  const access = await resolveAdminIdentity(request);
  if (!access.identity) return apiError(access.message, access.status);
  if (!canAnswerQuestions(access.identity.role)) return apiError("Observership applications are open to the Owner and Contributors only.", 403);
  if (!observershipEnabled()) return apiError("The observership program is switched off.", 404);

  const client = getSupabaseServerClient();
  const [applications, settings] = await Promise.all([
    client.from("observership_applications").select(COLUMNS).order("created_at", { ascending: false }).limit(LIST_LIMIT),
    client.from("observership_settings").select("accepting").eq("singleton", true).maybeSingle(),
  ]);
  const error = applications.error ?? settings.error;
  if (error) return apiError(missingTable(error.message) ? MIGRATION_HINT : "Could not read the observership applications.", 500);
  return Response.json({ data: applications.data ?? [], accepting: settings.data?.accepting === true }, { headers: PRIVATE });
}
