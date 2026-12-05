"use client";

import Link from "next/link";
import { IconFile } from "./icons";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import { CV_LIMIT, CV_TYPES, OBSERVERSHIP_INTERESTS, OBSERVERSHIP_ROLES, OPTIONAL_FIELDS, REQUIRED_FIELDS, STATUSES, type Application } from "../lib/observership";
import { downloadObservership, errorCode, observershipError, observershipRequest, saveObservership } from "../lib/observership-client";
import { observershipAccessCopy } from "../lib/observership-access-copy";
import ObservershipGuestAccess, { GUEST_ACCESS_CHANNEL } from "./ObservershipGuestAccess";
import { observershipCopy } from "../lib/observership-copy";
import { rememberObservershipReturn } from "../lib/observership-return";
import { countryOptions } from "../lib/countries";
import type { Locale } from "../lib/i18n";

export function ObservershipSignIn({ locale, path, registration = true }: { locale: Locale; path: string; registration?: boolean }) {
  const t = observershipCopy(locale);
  return <div className="observer-card">
    <p>{t.signInHint}</p>
    <div className="observer-actions">
      <Link href={`/${locale}/sign-in`} className="btn btn-primary" onClick={() => rememberObservershipReturn(path)}>{t.signIn}</Link>
      {registration && <Link href={`/${locale}/sign-up`} className="btn btn-outline" onClick={() => rememberObservershipReturn(path)}>{t.signUp}</Link>}
    </div>
  </div>;
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`observer-field${wide ? " observer-full" : ""}`}>{label}{children}</label>;
}

function dateTime(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Baghdad" }).format(new Date(value));
}

function ApplicationStatus({ app, locale, busy, act, download }: {
  app: Application; locale: Locale; busy: boolean;
  act: (id: string, action: string) => void; download: (id: string) => void;
}) {
  const t = observershipCopy(locale);
  const expired = app.offerExpired;
  const active = ["submitted", "review", "interview", "waitlisted", "offered", "accepted"].includes(app.status);
  return <article className="observer-card">
    <h2>{t.statuses[STATUSES.indexOf(app.status)]}</h2>
    {app.status === "interview" && app.interview && <dl>
      <dt>{t.interview}</dt><dd>{dateTime(app.interview.at, locale)}</dd>
      <dt>{t.interviewInstructions}</dt><dd>{app.interview.instructions}</dd>
    </dl>}
    {app.offer && ["offered", "accepted", "completed"].includes(app.status) && <>
      <h3>{t.offer}</h3>
      <dl>
        <dt>{t.unit}</dt><dd>{app.offer.unit}</dd>
        <dt>{t.supervisor}</dt><dd>{app.offer.supervisor}</dd>
        <dt>{t.from}</dt><dd>{app.offer.startDate}</dd>
        <dt>{t.to}</dt><dd>{app.offer.endDate}</dd>
        <dt>{t.schedule}</dt><dd>{app.offer.schedule}</dd>
        <dt>{t.scope}</dt><dd>{app.offer.scope}</dd>
        <dt>{t.requirements}</dt><dd>{app.offer.requirements}</dd>
        {app.status === "offered" && <><dt>{t.deadline}</dt><dd>{dateTime(app.offer.expiresAt, locale)}</dd></>}
      </dl>
      {app.status === "offered" && expired && <p>{t.offerExpired}</p>}
      {app.status === "accepted" && !app.cleared_at && <p>{locale === "ar" ? "استكمل إجراءات الزيارة مع المشرف قبل بدء الحضور." : "Complete visitor clearance with your supervisor before attending."}</p>}
    </>}
    <div className="observer-actions">
      {app.status === "offered" && !expired && <button className="btn btn-primary" disabled={busy} onClick={() => act(app.id, "accept")}>{t.accept}</button>}
      {app.status === "offered" && <button className="btn btn-outline" disabled={busy} onClick={() => act(app.id, "decline_offer")}>{t.decline}</button>}
      {active && app.status !== "offered" && <button className="btn btn-outline" disabled={busy} onClick={() => act(app.id, "withdraw")}>{t.withdraw}</button>}
      {app.award && <button className="btn btn-primary" disabled={busy} onClick={() => download(app.award!.id)}>{t.download}</button>}
    </div>
  </article>;
}

const EMPTY_PROFILE = { firstName: "", lastName: "", email: "", institution: "", country: "", kind: "" };

export default function ObservershipMember({ locale, mode, accepting, guestApply, previewInbox }: {
  locale: Locale; mode: "apply" | "status"; accepting: boolean; guestApply: boolean; previewInbox?: string;
}) {
  const t = observershipCopy(locale);
  const base = `/${locale}/observership`;
  const [apps, setApps] = useState<Application[]>();
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const access = observershipAccessCopy(locale);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [cv, setCv] = useState<{ file: File; id: string }>();
  const [cvName, setCvName] = useState("");

  const load = useCallback(async () => {
    const response = await observershipRequest("");
    const data = await response.json() as { applications: Application[]; email: string; kind: "account" | "guest" };
    let profile = { ...EMPTY_PROFILE, email: data.email, kind: data.kind };
    if (data.kind === "account") {
      const session = await getSupabaseBrowserClient().auth.getSession();
      const info = session.data.session?.user.user_metadata ?? {};
      profile = {
        ...profile, firstName: info.first_name || "", lastName: info.last_name || "",
        institution: info.organisation || "", country: info.country || "",
      };
    }
    setProfile(profile);
    setApps(data.applications);
    setError("");
  }, []);

  useEffect(() => {
    const refresh = () => void load().catch((problem) => setError(errorCode(problem)));
    refresh();
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(GUEST_ACCESS_CHANNEL);
    channel.addEventListener("message", refresh);
    return () => channel.close();
  }, [load]);

  function showError(problem: unknown) {
    const code = errorCode(problem);
    if (code === "verify_email" || code === "sign_in") {
      setProfile(EMPTY_PROFILE);
      setApps(undefined);
      setCv(undefined);
    }
    setError(code);
  }

  async function endAccess() {
    try {
      await saveObservership("/access", { action: "end" });
      window.location.reload();
    } catch (problem) {
      showError(problem);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile.email) return setError("verify_email");
    const form = new FormData(event.currentTarget);
    const file = form.get("cv");
    if (!(file instanceof File) || !file.size) return setError("cv_required");
    const type = file.name.toLowerCase().endsWith(".pdf") ? CV_TYPES.pdf : file.name.toLowerCase().endsWith(".docx") ? CV_TYPES.docx : "";
    if (!type || file.size > CV_LIMIT) return setError("cv_invalid");
    setError("");
    let cvId = cv?.file.name === file.name && cv.file.lastModified === file.lastModified && cv.file.size === file.size ? cv.id : "";
    try {
      if (!cvId) {
        setBusy(t.uploading);
        const response = await observershipRequest("/cv", { method: "POST", body: file, headers: { "content-type": type } });
        cvId = (await response.json() as { id: string }).id;
        setCv({ file, id: cvId });
      }
      setBusy(t.working);
      const payload = Object.fromEntries(form);
      delete payload.cv;
      await saveObservership("", {
        ...payload, action: "submit", locale, cvId, interests: form.getAll("interests"), declaration: form.get("declaration") === "on",
      });
      window.location.assign(`${base}/my-application`);
    } catch (problem) {
      const code = errorCode(problem);
      if (code === "cv_required") setCv(undefined);
      showError(problem);
    } finally {
      setBusy("");
    }
  }

  async function mutate(id: string, action: string) {
    if (action === "withdraw" && !window.confirm(t.withdraw + "?")) return;
    setBusy(t.working);
    setError("");
    try {
      await saveObservership("", { id, action });
      await load();
    } catch (problem) {
      showError(problem);
    } finally {
      setBusy("");
    }
  }

  async function download(id: string) {
    setBusy(t.working);
    try {
      await downloadObservership(`/certificate?id=${id}`, "sst-observership-certificate.pdf");
    } catch (problem) {
      showError(problem);
    } finally {
      setBusy("");
    }
  }

  if (mode === "apply" && !accepting) return <div className="observer-card"><p>{t.pausedBody}</p><Link className="btn btn-outline" href={`${base}/my-application`}>{t.status}</Link></div>;
  const needsEmail = error === "verify_email" || error === "sign_in";
  if (mode === "apply" && !guestApply && profile.kind !== "account") {
    if (needsEmail || profile.kind === "guest") return <ObservershipSignIn locale={locale} path={`${base}/apply`} />;
    return <p role="status">{error ? observershipError(error, t) : t.loading}</p>;
  }
  if (mode === "status" && !apps) {
    if (needsEmail) return <ObservershipGuestAccess locale={locale} mode="status" previewInbox={previewInbox} refresh={load} />;
    return <p role="status">{error ? observershipError(error, t) : t.loading}</p>;
  }
  const active = apps?.some((app) => !["completed", "declined", "withdrawn"].includes(app.status));
  if (apps && (mode === "status" || active)) return <div className="observer-board">
    {error && <p role="alert" className="observer-errors">{observershipError(error, t)}</p>}
    {busy && <p role="status">{busy}</p>}
    {!apps.length && <p>{t.empty}</p>}
    {apps.map((app) => <ApplicationStatus key={app.id} app={app} locale={locale} busy={Boolean(busy)} act={mutate} download={download} />)}
    <div className="observer-actions">
      {!active && (guestApply || profile.kind === "account") && <Link className="btn btn-primary" href={`${base}/apply`}>{t.apply}</Link>}
      {profile.kind === "guest" && <button className="btn btn-outline" type="button" onClick={() => void endAccess()}>{access.end}</button>}
    </div>
  </div>;

  const optional = (label: string) => `${label} (${t.optional})`;
  return <div className="observer-board observer-application">
    {!profile.email && <ObservershipGuestAccess locale={locale} mode="apply" previewInbox={previewInbox} refresh={load} />}
    <form onSubmit={submit} className="observer-form observer-application-form">
      <fieldset>
        <legend>{t.personal}</legend>
        <div className="observer-fields observer-personal">
          <Field label={optional(t.honorific)}><input name="title" maxLength={OPTIONAL_FIELDS.title} autoComplete="honorific-prefix" /></Field>
          <Field label={t.firstName}><input name="firstName" defaultValue={profile.firstName} required maxLength={REQUIRED_FIELDS.firstName} autoComplete="given-name" /></Field>
          <Field label={t.lastName}><input name="lastName" defaultValue={profile.lastName} required maxLength={REQUIRED_FIELDS.lastName} autoComplete="family-name" /></Field>
          {profile.email && <Field label={t.email} wide><input value={profile.email} type="email" readOnly dir="ltr" /></Field>}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.professional}</legend>
        <div className="observer-fields">
          <Field label={t.role}>
            <select name="role" required defaultValue="">
              <option value="" disabled>{t.choose}</option>
              {OBSERVERSHIP_ROLES.map((role, index) => <option value={role} key={role}>{t.roles[index]}</option>)}
            </select>
          </Field>
          <Field label={t.training}><input required name="training" maxLength={REQUIRED_FIELDS.training} /></Field>
          <Field label={t.specialty}><input required name="specialty" maxLength={REQUIRED_FIELDS.specialty} /></Field>
          <Field label={t.institution}><input required name="institution" maxLength={REQUIRED_FIELDS.institution} defaultValue={profile.institution} autoComplete="organization" /></Field>
          <Field label={t.country}>
            <select name="country" required defaultValue={profile.country} autoComplete="country-name">
              <option value="" disabled>{t.choose}</option>
              {countryOptions(locale, profile.country).map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label={optional(t.affiliation)}><input name="affiliation" maxLength={OPTIONAL_FIELDS.affiliation} /></Field>
          <div className="observer-full observer-interest-group" role="group" aria-labelledby="observer-interests-label">
            <p id="observer-interests-label">{optional(t.interests)}</p>
            <div className="observer-options">
              {OBSERVERSHIP_INTERESTS.map((interest, index) => (
                <label className="observer-check observer-option" key={interest}>
                  <input type="checkbox" name="interests" value={interest} />
                  <span>{t.areas[index]}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.background}</legend>
        <div className="observer-fields">
          <Field label={optional(t.homeSupervisor)} wide><input name="homeSupervisor" maxLength={OPTIONAL_FIELDS.homeSupervisor} /></Field>
          <Field label={optional(t.bio)}><textarea name="bio" maxLength={OPTIONAL_FIELDS.bio} rows={4} /></Field>
          <Field label={optional(t.publications)}><textarea name="publications" maxLength={OPTIONAL_FIELDS.publications} rows={4} /></Field>
          <Field label={t.goals} wide><textarea name="goals" required maxLength={REQUIRED_FIELDS.goals} rows={4} /></Field>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.supporting}</legend>
        <label className="observer-upload">
          <IconFile aria-hidden="true" size={23} />
          <span className="observer-upload-copy">
            <strong>{t.cvLabel}</strong>
            <span id="cv-help">{t.cvHelp}{!profile.email && ` ${access.verifyHelp}`}</span>
            {cvName && <bdi className="observer-filename" role="status">{cvName}</bdi>}
          </span>
          <span className="observer-upload-action" aria-hidden="true">{cvName ? t.replaceCv : t.chooseCv}</span>
          <input
            type="file"
            name="cv"
            accept=".pdf,.docx"
            required
            disabled={!profile.email}
            aria-label={t.cvLabel}
            aria-describedby="cv-help"
            onChange={(event) => {
              setCv(undefined);
              setCvName(event.currentTarget.files?.[0]?.name ?? "");
            }}
          />
        </label>
      </fieldset>
      <div className="observer-card observer-privacy">
        <h2>{t.privacy}</h2>
        <p>{t.privacyText}</p>
        <label className="observer-check observer-declaration">
          <input name="declaration" type="checkbox" required />
          <span>{t.declaration}</span>
        </label>
      </div>
      {error && !needsEmail && <p role="alert" className="observer-errors">{observershipError(error, t)}</p>}
      <div className="observer-submit">
        <button className="btn btn-primary" disabled={!profile.email || Boolean(busy)}>{t.submit}</button>
        <p role="status">{busy}</p>
      </div>
    </form>
  </div>;
}
