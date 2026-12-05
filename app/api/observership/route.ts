import { refuseForeignRequest } from "../../lib/inbox-server";
import { authorizeApplicant, guestApplicationsEnabled } from "../../lib/observership-access";
import { DECLARATION_VERSION, record, validId, validateAction, validateApplicant } from "../../lib/observership";
import {
  APPLICATION_COLUMNS, AWARD_COLUMNS, applicantView, databaseFailure, failure, notifyApplicant, notifyTeam, result,
} from "../../lib/observership-server";

export async function GET(request: Request) {
  const auth = await authorizeApplicant(request);
  if (auth instanceof Response) return auth;
  const { id: ownerId, email, kind, client } = auth;
  const { data, error } = await client.from("observership_applications")
    .select(`${APPLICATION_COLUMNS},awards:observership_certificates(${AWARD_COLUMNS})`)
    .eq(kind === "guest" ? "guest_id" : "account_id", ownerId).order("created_at", { ascending: false }).limit(30);
  if (error) return databaseFailure(error);
  return result({ email, kind, applications: (data ?? []).map(applicantView) });
}

export async function POST(request: Request) {
  const blocked = refuseForeignRequest(request);
  if (blocked) return failure("invalid_request", blocked);
  const auth = await authorizeApplicant(request);
  if (auth instanceof Response) return auth;
  const { id: ownerId, email, kind, client } = auth;
  const body = record(await request.json().catch(() => null));
  if (!body) return failure("invalid_request", 400);
  if (body.action === "submit") {
    const applicant = validateApplicant(body);
    if (!applicant) return failure("invalid_application", 400);
    if (!validId(body.cvId)) return failure("cv_required", 400);
    const fields = {
      application_locale: body.locale === "ar" ? "ar" : "en",
      form: applicant, document_id: body.cvId, declaration: DECLARATION_VERSION,
    };
    if (kind === "guest" && !guestApplicationsEnabled()) return failure("admissions_paused", 409);
    const { data: id, error } = kind === "guest"
      ? await client.rpc("observership_submit_guest", { ...fields, owner_id: ownerId })
      : await client.rpc("observership_submit", { ...fields, applicant_id: ownerId, applicant_email: email });
    if (error) return databaseFailure(error);
    const { data: event } = await client.from("observership_events").select("id").eq("application_id", id).eq("action", "submitted").maybeSingle();
    if (event) await notifyApplicant(client, request, id, event.id);
    await notifyTeam(client, request, id, "submitted");
    return result({ id }, 201);
  }
  const action = validateAction(body);
  if (!action || !["accept", "decline_offer", "withdraw"].includes(action.action)) return failure("invalid_request", 400);
  const { data: eventId, error } = await client.rpc("observership_transition", {
    application_id: action.id, actor_id: kind === "account" ? ownerId : null,
    ...(kind === "guest" ? { guest_actor_id: ownerId } : {}), action_name: action.action, payload: action.payload,
  });
  if (error) return databaseFailure(error);
  await notifyApplicant(client, request, action.id, eventId);
  await notifyTeam(client, request, action.id, action.action);
  return result({ ok: true });
}
