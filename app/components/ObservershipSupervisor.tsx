"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Locale } from "../lib/i18n";
import { OBSERVERSHIP_ROLES, STATUSES, type SupervisorApplication } from "../lib/observership";
import { downloadObservership, errorCode, observershipError, observershipRequest, saveObservership } from "../lib/observership-client";
import { observershipCopy } from "../lib/observership-copy";
import { ObservershipSignIn } from "./ObservershipMember";

type Queue = {
  settings: { accepting: boolean; max_concurrent: number };
  applications: SupervisorApplication[];
  identity: { account_id: string; display_name: string };
};

function SupervisorCard({ app, own, locale, busy, dispatch }: {
  app: SupervisorApplication; own: boolean; locale: Locale; busy: boolean;
  dispatch: (payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = observershipCopy(locale);
  const label = (en: string, ar: string) => locale === "ar" ? ar : en;
  const [selected, setSelected] = useState("");
  const [fileError, setFileError] = useState("");
  const name = `${app.applicant.firstName} ${app.applicant.lastName}`;
  const options = new Map<string, string>();
  if (!app.supervisor_id && app.status === "submitted") options.set("review", label("Claim for review", "تولّي المراجعة"));
  if (own && ["review", "interview", "waitlisted"].includes(app.status)) {
    options.set("interview", label("Schedule interview", "جدولة مقابلة"));
    if (app.interview && app.status !== "review") options.set("offer", label("Make offer", "تقديم عرض"));
    if (app.status !== "waitlisted") options.set("waitlist", label("Waitlist", "الإضافة إلى قائمة الانتظار"));
    options.set("decline", label("Decline application", "رفض الطلب"));
  }
  if (own && app.status === "offered" && app.offerExpired) {
    options.set("review", label("Reopen expired offer", "إعادة فتح العرض المنتهي"));
  }
  if (own && app.status === "accepted") {
    if (!app.cleared_at) options.set("clear", label("Record visitor clearance", "تسجيل الموافقة على الزيارة"));
    else options.set("complete", label("Confirm completion", "تأكيد الإتمام"));
  }
  if (own && app.status === "completed") {
    if (app.award) options.set("revoke", label("Revoke certificate", "إلغاء الشهادة"));
    else options.set("issue", label("Sign and issue certificate", "توقيع الشهادة وإصدارها"));
  }
  const current = options.has(selected) ? selected : "";
  const details: [string, string][] = [
    [t.honorific, app.applicant.title], [t.email, app.email],
    [t.role, t.roles[OBSERVERSHIP_ROLES.findIndex((role) => role === app.applicant.role)] ?? app.applicant.role],
    [t.training, app.applicant.training], [t.specialty, app.applicant.specialty], [t.institution, app.applicant.institution],
    [t.country, app.applicant.country], [t.affiliation, app.applicant.affiliation], [t.homeSupervisor, app.applicant.homeSupervisor],
    [t.interests, app.applicant.interests.join(", ")], [t.bio, app.applicant.bio], [t.publications, app.applicant.publications], [t.goals, app.applicant.goals],
  ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of ["at", "expiresAt"]) {
      if (fields[key]) fields[key] = `${fields[key]}+03:00`;
    }
    if (await dispatch({ ...fields, id: app.id, action: current })) setSelected("");
  }

  async function download() {
    setFileError("");
    try {
      await downloadObservership(`/cv?application=${app.id}`, "observership-cv");
    } catch (error) {
      setFileError(errorCode(error));
    }
  }

  return <article className="observer-card">
    <h2>{name}</h2>
    <p className="observer-status">{t.statuses[STATUSES.indexOf(app.status)]}</p>
    <details><summary>{t.professional}</summary><dl>
      {details.filter(([, value]) => value).map(([key, value]) =>
        <div className="observer-detail-row" key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
    </dl></details>
    {app.interview && <details><summary>{t.interview}</summary>
      <p>{new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Baghdad" }).format(new Date(app.interview.at))}</p>
      <p>{app.interview.instructions}</p>
    </details>}
    {app.offer && <details><summary>{t.offer}</summary><dl>
      <dt>{t.unit}</dt><dd>{app.offer.unit}</dd><dt>{t.from}</dt><dd>{app.offer.startDate}</dd><dt>{t.to}</dt><dd>{app.offer.endDate}</dd>
      <dt>{t.schedule}</dt><dd>{app.offer.schedule}</dd><dt>{t.scope}</dt><dd>{app.offer.scope}</dd>
      <dt>{t.requirements}</dt><dd>{app.offer.requirements}</dd>
    </dl></details>}
    {app.completion && <p>{app.completion}</p>}
    {fileError && <p role="alert">{observershipError(fileError, t)}</p>}
    {own && <div className="observer-actions">
      <button className="btn btn-outline" type="button" disabled={busy} onClick={() => void download()}>{t.downloadCv}</button>
      {app.notice && !app.notice.sent_at && <button className="btn btn-outline" type="button" disabled={busy}
        onClick={() => void dispatch({ action: "retry_notice", id: app.id, eventId: app.notice?.id })}>{label("Retry pending email", "إعادة إرسال البريد")}</button>}
    </div>}
    {options.size > 0 && <form className="observer-form" onSubmit={submit}>
      <label className="observer-field">{label("Action", "الإجراء")}
        <select value={current} onChange={(event) => setSelected(event.target.value)}>
          <option value="">{t.choose}</option>{[...options].map(([value, title]) => <option value={value} key={value}>{title}</option>)}
        </select>
      </label>
      {current === "interview" && <>
        <label className="observer-field">{t.interview} (UTC+3)<input type="datetime-local" name="at" required /></label>
        <label className="observer-field">{t.interviewInstructions}<textarea name="instructions" maxLength={1200} required /></label>
      </>}
      {current === "offer" && <div className="observer-fields">
        <label className="observer-check observer-full">
          <input type="checkbox" name="interviewComplete" required />
          {label("The interview took place and the applicant agreed to these placement terms.", "أُجريت المقابلة ووافق المتقدّم على تفاصيل الالتحاق.")}
        </label>
        <label className="observer-field">{t.unit}<input name="unit" maxLength={160} required /></label>
        <label className="observer-field">{t.deadline} (UTC+3)<input name="expiresAt" type="datetime-local" required /></label>
        <label className="observer-field">{t.from}<input name="startDate" type="date" required /></label>
        <label className="observer-field">{t.to}<input name="endDate" type="date" required /></label>
        <label className="observer-field">{t.schedule}<textarea name="schedule" maxLength={1200} required /></label>
        <label className="observer-field">{t.scope}<textarea name="scope" maxLength={1600} required /></label>
        <label className="observer-field observer-full">{t.requirements}<textarea name="requirements" maxLength={2500} required /></label>
      </div>}
      {current === "complete" && <label className="observer-field">{label("Evidence of agreed completion", "إثبات استيفاء المتطلبات")}
        <textarea name="evidence" maxLength={2000} required /></label>}
      {current === "issue" && <label className="observer-field">{label("Name for the certificate", "الاسم على الشهادة")}
        <input name="name" maxLength={160} defaultValue={name} required /></label>}
      {current === "revoke" && <label className="observer-field">{label("Reason for revocation", "سبب الإلغاء")}
        <textarea name="reason" maxLength={1200} required /></label>}
      <button className="btn btn-primary" disabled={busy || !current}>{options.get(current) ?? t.choose}</button>
    </form>}
  </article>;
}

export default function ObservershipSupervisor({ locale }: { locale: Locale }) {
  const t = observershipCopy(locale);
  const [queue, setQueue] = useState<Queue>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const response = await observershipRequest("/supervisor");
    setQueue(await response.json() as Queue);
  }
  useEffect(() => {
    void observershipRequest("/supervisor").then((response) => response.json())
      .then((data) => setQueue(data as Queue)).catch((problem) => setError(errorCode(problem)));
  }, []);

  async function dispatch(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      await saveObservership("/supervisor", payload);
      await load();
      return true;
    } catch (problem) {
      setError(errorCode(problem));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (error === "sign_in") return <ObservershipSignIn locale={locale} path={`/${locale}/observership/supervisor`} registration={false} />;
  if (!queue) return <p role="status">{error ? observershipError(error, t) : t.loading}</p>;
  return <div className="observer-board">
    <div className="observer-card">
      <strong className="observer-status">{queue.settings.accepting ? t.open : t.paused}</strong>
      <div className="observer-actions">
        <button className="btn btn-outline" disabled={busy}
          onClick={() => void dispatch({ action: "admissions", accepting: !queue.settings.accepting })}>
          {queue.settings.accepting ? (locale === "ar" ? "إيقاف التقديم مؤقتاً" : "Pause applications") :
            (locale === "ar" ? "فتح باب التقديم" : "Open applications")}
        </button>
      </div>
    </div>
    {error && <p role="alert" className="observer-errors">{observershipError(error, t)}</p>}
    {busy && <p role="status">{t.working}</p>}
    {!queue.applications.length && <p>{locale === "ar" ? "لا توجد طلبات بعد." : "There are no applications yet."}</p>}
    {queue.applications.map((app) => <SupervisorCard key={app.id} app={app} locale={locale}
      own={app.supervisor_id === queue.identity.account_id} busy={busy} dispatch={dispatch} />)}
  </div>;
}
