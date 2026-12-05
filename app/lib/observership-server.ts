import { getSupabaseServerClient } from "../../lib/supabase/server";
import { config, emailLayout, sendResendEmail, siteOrigin } from "./inbox-server";
import { APPLICANT_NOTICES, type Applicant, type Application, type Award, type SupervisorApplication } from "./observership";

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

/**
 * Where the "new application" and "applicant responded" alerts go. Falls back
 * to the patient-questions team address, as the MDT alert does.
 */
export function observershipTeamAddress(): string {
  return config("OBSERVERSHIP_TEAM_EMAIL") || config("QUESTIONS_ALERT_EMAILS") || config("QUESTIONS_TEAM_EMAIL");
}

const TEAM_ALERTS: Record<string, string> = {
  submitted: "A new Surgical Observership application has arrived.",
  accept: "An applicant accepted their placement offer.",
  decline_offer: "An applicant declined their placement offer.",
  withdraw: "An applicant withdrew their observership application.",
};

/**
 * Tells the team mailbox that an applicant did something. The alert carries a
 * short professional summary only. The CV, biography, publications and goals
 * stay in the admissions workspace, because mail is less private than the site.
 * A failed alert never fails the applicant's request; the workspace still
 * lists the application.
 */
export async function notifyTeam(client: ObservershipClient, request: Request, appId: string, action: string) {
  const headline = TEAM_ALERTS[action];
  const to = observershipTeamAddress();
  if (!headline || !to || config("SST_OBSERVERSHIP_PREVIEW") === "1") return;
  try {
    const { data: app } = await client.from("observership_applications")
      .select("email,applicant,status").eq("id", appId).maybeSingle<{ email: string; applicant: Applicant; status: string }>();
    if (!app) return;
    const { applicant } = app;
    const summary = [
      `Name: ${[applicant.title, applicant.firstName, applicant.lastName].filter(Boolean).join(" ")}`,
      `Email: ${app.email}`,
      `Role: ${applicant.role} (${applicant.training})`,
      `Specialty or field: ${applicant.specialty}`,
      `Institution: ${applicant.institution}, ${applicant.country}`,
    ];
    const link = new URL("/en/observership/supervisor", siteOrigin(request)).href;
    const lines = [headline, summary.join("\n"), "Open the admissions workspace for the full application and CV."];
    const sent = await sendResendEmail({
      to,
      subject: `Observership: ${headline.replace(/\.$/, "")}`,
      html: emailLayout("en", { paragraphs: lines, action: { label: "Open admissions", href: link } }),
      text: [...lines, "", link].join("\n\n"),
      idempotencyKey: `observership-team/${appId}/${action}/${app.status}`,
    });
    if (!sent) console.error("[observership] team alert not delivered for", action);
  } catch {
    console.error("[observership] team alert failed for", action);
  }
}

export async function notifyApplicant(client: ObservershipClient, request: Request, appId: string, eventId: string) {
  if (config("SST_OBSERVERSHIP_SEND_EMAIL") !== "1") return;
  try {
    const { data: event } = await client.from("observership_events")
      .select("id,action,created_at,sent_at,notify").eq("id", eventId).eq("application_id", appId).maybeSingle();
    if (!event?.notify || event.sent_at) return;
    const line = APPLICANT_NOTICES[event.action];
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
