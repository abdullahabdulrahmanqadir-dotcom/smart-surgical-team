import { refuseForeignRequest } from "../../../lib/inbox-server";
import { record, validId, validateAction } from "../../../lib/observership";
import {
  APPLICATION_COLUMNS, AWARD_COLUMNS, authorize, databaseFailure, failure, notifyApplicant, result, supervisor, supervisorView,
} from "../../../lib/observership-server";

export async function GET(request: Request) {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const identity = await supervisor(client, user.id);
  if (identity instanceof Response) return identity;
  const [settings, queue] = await Promise.all([
    client.from("observership_settings").select("accepting,max_concurrent").eq("singleton", true).single(),
    client.from("observership_applications")
      .select(`${APPLICATION_COLUMNS},supervisor_id,completion,awards:observership_certificates(${AWARD_COLUMNS}),notices:observership_events(id,action,sent_at,created_at)`)
      .or(`supervisor_id.is.null,supervisor_id.eq.${user.id}`).eq("notices.notify", true)
      .order("created_at", { referencedTable: "notices", ascending: false }).limit(1, { referencedTable: "notices" })
      .order("created_at", { ascending: false }).limit(150),
  ]);
  if (settings.error || queue.error) return failure("unavailable", 503);
  return result({ settings: settings.data, applications: (queue.data ?? []).map(supervisorView), identity });
}

export async function POST(request: Request) {
  const blocked = refuseForeignRequest(request);
  if (blocked) return failure("invalid_request", blocked);
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  const { client, user } = auth;
  const identity = await supervisor(client, user.id);
  if (identity instanceof Response) return identity;
  const body = record(await request.json().catch(() => null));
  if (!body) return failure("invalid_request", 400);
  if (body.action === "admissions") {
    if (typeof body.accepting !== "boolean") return failure("invalid_request", 400);
    const { error } = await client.from("observership_settings").update({ accepting: body.accepting }).eq("singleton", true);
    return error ? databaseFailure(error) : result({ ok: true });
  }
  if (body.action === "retry_notice" && validId(body.id) && validId(body.eventId)) {
    const { data } = await client.from("observership_applications").select("id").eq("id", body.id).eq("supervisor_id", user.id).maybeSingle();
    if (!data) return failure("not_found", 404);
    await notifyApplicant(client, request, body.id, body.eventId);
    return result({ ok: true });
  }
  const action = validateAction(body);
  if (!action || ["accept", "decline_offer", "withdraw"].includes(action.action)) return failure("invalid_request", 400);
  const { data: eventId, error } = await client.rpc("observership_transition", {
    application_id: action.id, actor_id: user.id, action_name: action.action, payload: action.payload,
  });
  if (error) return databaseFailure(error);
  await notifyApplicant(client, request, action.id, eventId);
  return result({ ok: true });
}
