import { getSupabaseServerClient } from "../../lib/supabase/server";
import { config, emailLayout, sendResendEmail, siteOrigin } from "./inbox-server";
import type { Application, Award, SupervisorApplication } from "./observership";

export type ObservershipClient = ReturnType<typeof getSupabaseServerClient>;
export const CV_BUCKET = "sst-observership-cv";
export const PRIVATE_HEADERS = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow, noarchive",
};

export function observershipEnabled() {
  return config("SST_OBSERVERSHIP_ENABLED") === "1";
}

export function result(data: unknown, status = 200) {
  return Response.json(data, { status, headers: PRIVATE_HEADERS });
}

export function failure(error: string, status: number) {
  return result({ error }, status);
}

export async function authorize(request: Request) {
  if (!observershipEnabled()) return failure("not_found", 404);
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!token) return failure("sign_in", 401);
  try {
    const client = getSupabaseServerClient();
    const { data: { user }, error } = await client.auth.getUser(token);
    if (error || !user?.email || !user.email_confirmed_at) return failure("sign_in", 401);
    return { client, user };
  } catch {
    return failure("unavailable", 503);
  }
}

export async function supervisor(client: ObservershipClient, id: string) {
  const { data, error } = await client.from("observership_supervisors")
    .select("account_id,display_name,display_title").eq("account_id", id).maybeSingle();
  return error ? failure("unavailable", 503) : data ?? failure("forbidden", 403);
}

export async function acceptingApplications() {
  if (!observershipEnabled()) return false;
  try {
    const { data } = await getSupabaseServerClient().from("observership_settings")
      .select("accepting").eq("singleton", true).maybeSingle();
    return data?.accepting === true;
  } catch {
    return false;
  }
}

export function databaseFailure(error: { code?: string; message: string }) {
  const messages: Record<string, number> = {
    admissions_paused: 409, cv_required: 400, invalid_transition: 409,
    at_capacity: 409, invalid_offer: 400, not_found: 404, too_many: 429, already_exists: 409,
  };
  if (error.code === "23505") return failure("already_exists", 409);
  return Object.hasOwn(messages, error.message)
    ? failure(error.message, messages[error.message])
    : failure("unavailable", 503);
}

export const APPLICATION_COLUMNS = "id,locale,email,applicant,status,interview,offer,updated_at,cleared_at";
export const AWARD_COLUMNS = "id,code,issued_at,revoked_at,snapshot";
type ApplicationRow = Omit<Application, "award" | "offerExpired"> & { awards: Award[] };
export function applicantView({ awards, ...row }: ApplicationRow): Application {
  const offer = row.status === "review" ? null : row.offer;
  return { ...row, offer, offerExpired: Boolean(offer && Date.parse(offer.expiresAt) <= Date.now()), award: awards.find((award) => !award.revoked_at) ?? null };
}

type Notice = { id: string; action: string; sent_at: string | null; created_at: string };
export function supervisorView(row: ApplicationRow & { supervisor_id: string | null; completion: string | null; notices: Notice[] }): SupervisorApplication {
  const { notices, supervisor_id, completion, ...application } = row;
  return { ...applicantView(application), supervisor_id, completion, notice: notices[0] ?? null };
}

const NOTICE_TEXT: Record<string, [string, string]> = {
  submitted: ["We received your observership application.", "استلمنا طلبك للانضمام إلى برنامج الملاحظة السريرية."],
  interview: ["You have been invited to an interview.", "تمت دعوتك لإجراء مقابلة."],
  offered: ["A placement offer is ready for your review.", "عرض التدريب بالملاحظة جاهز للمراجعة."],
  accepted: ["We recorded your acceptance. View your application for the next steps.", "تم تسجيل قبولك. راجع طلبك للاطلاع على الخطوات التالية."],
  waitlisted: ["Your observership application is on the waiting list.", "طلبك للانضمام إلى برنامج الملاحظة السريرية على قائمة الانتظار."],
  declined: ["A decision on your observership application is available.", "صدر قرار بشأن طلبك للانضمام إلى برنامج الملاحظة السريرية."],
  issue: ["Your certificate of completion is available on your application page.", "شهادة الإتمام متاحة في صفحة طلبك."],
  revoke: ["There is an update to your certificate record.", "هناك تحديث على سجل شهادتك."],
};

export async function notifyApplicant(client: ObservershipClient, request: Request, appId: string, eventId: string) {
  if (config("SST_OBSERVERSHIP_SEND_EMAIL") !== "1") return;
  try {
    const { data: event } = await client.from("observership_events")
      .select("id,action,created_at,sent_at,notify").eq("id", eventId).eq("application_id", appId).maybeSingle();
    if (!event?.notify || event.sent_at) return;
    const line = NOTICE_TEXT[event.action];
    if (!line) return;
    const { data: app } = await client.from("observership_applications").select("email,locale").eq("id", appId).maybeSingle();
    if (!app) return;
    const locale = app.locale === "ar" ? "ar" : "en";
    const text = line[locale === "ar" ? 1 : 0];
    const link = new URL(`/${locale}/observership/my-application`, siteOrigin(request)).href;
    const label = locale === "ar" ? "عرض الطلب" : "View your application";
    const started = new Date().toISOString();
    await client.from("observership_events").update({ attempted_at: started }).eq("id", eventId);
    const sent = await sendResendEmail({
      to: app.email,
      subject: locale === "ar" ? "برنامج الملاحظة السريرية | فريق سمارت الجراحي" : "Surgical Observership | Smart Surgical Team",
      html: emailLayout(locale, { paragraphs: [text], action: { label, href: link } }),
      text: `${text}\n\n${link}`,
      idempotencyKey: `observership/${eventId}`,
    });
    if (sent) await client.from("observership_events").update({ sent_at: started }).eq("id", eventId);
  } catch {
    // The saved workflow event is still available for retry in the supervisor's queue.
  }
}
