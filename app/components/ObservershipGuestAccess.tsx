"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import type { Locale } from "../lib/i18n";
import { observershipAccessCopy } from "../lib/observership-access-copy";
import { observershipCopy } from "../lib/observership-copy";
import { errorCode, observershipError, saveObservership } from "../lib/observership-client";
import { rememberObservershipReturn } from "../lib/observership-return";
import { useTurnstile } from "./Turnstile";

export const GUEST_ACCESS_CHANNEL = "sst-observership-email-access";
const subscribeHydration = () => () => {};

export default function ObservershipGuestAccess({ locale, mode, previewInbox, refresh }: {
  locale: Locale; mode: "apply" | "status"; previewInbox?: string; refresh: () => Promise<void>;
}) {
  const t = observershipAccessCopy(locale);
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const captcha = useTurnstile(locale);
  const status = mode === "status";
  const preview = Boolean(previewInbox);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setBusy(true);
    setError("");
    try {
      const captchaToken = preview ? undefined : await captcha.getToken();
      await saveObservership("/access", { action: "request", email, locale, destination: status ? "my-application" : "apply", captchaToken });
      setSent(email.trim().toLowerCase());
    } catch (problem) {
      setError(errorCode(problem));
    } finally {
      if (!preview) captcha.reset();
      setBusy(false);
    }
  }

  async function check() {
    setError("");
    try {
      await refresh();
    } catch (problem) {
      setError(errorCode(problem));
    }
  }

  return <div className="observer-card observer-access">
    <h2>{t.title}</h2>
    <p>{status ? t.statusIntro : t.applyIntro}</p>
    {preview && <p className="observer-muted">{t.demoAddress}</p>}
    <form className="observer-form" method="post" onSubmit={send}>
      <div className="observer-email-row">
        <label className="observer-field">{t.address}
          <input type="email" name="email" autoComplete="email" required maxLength={254} dir="ltr" />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!hydrated || busy}>{busy ? t.sending : t.send}</button>
      </div>
      {!preview && captcha.widget}
    </form>
    {error && <p role="alert" className="observer-errors">{observershipError(error, observershipCopy(locale))}</p>}
    {sent && <>
      <p role="status">{status ? t.sentForStatus : t.sent}</p>
      <div className="observer-actions">
        <button type="button" className="btn btn-outline" onClick={() => void check()}>{t.check}</button>
        {previewInbox && <a className="btn btn-outline" href={`${previewInbox}?email=${encodeURIComponent(sent)}`} target="_blank" rel="noreferrer">{t.demo}</a>}
      </div>
    </>}
    {status && <p><Link className="observer-back" href={`/${locale}/sign-in`}
      onClick={() => rememberObservershipReturn(`/${locale}/observership/my-application`)}>{t.legacy}</Link></p>}
  </div>;
}

export function ObservershipConfirmEmail({ locale }: { locale: Locale }) {
  const t = observershipAccessCopy(locale);
  const [token, setToken] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = `/${locale}/observership`;

  useEffect(() => {
    const value = window.location.hash.slice(1);
    if (window.location.hash) history.replaceState(history.state, "", location.pathname);
    void Promise.resolve().then(() => setToken(value));
  }, []);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const response = await saveObservership("/access", { action: "confirm", token });
      const { destination } = await response.json() as { destination: string };
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(GUEST_ACCESS_CHANNEL);
        channel.postMessage("confirmed");
        channel.close();
      }
      window.location.replace(`${base}/${destination === "apply" ? "apply" : "my-application"}`);
    } catch (problem) {
      setError(errorCode(problem));
      setBusy(false);
    }
  }

  const usable = token !== undefined && /^[A-Za-z0-9_-]{43}$/.test(token) && error !== "invalid_link";
  return <div className="observer-card observer-board">
    {usable ? <>
      <p>{t.confirmIntro}</p>
      <div><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>{busy ? t.confirming : t.confirm}</button></div>
      {error && <p role="alert">{observershipError(error, observershipCopy(locale))}</p>}
    </> : token === undefined ? <p role="status">{observershipCopy(locale).loading}</p> : <>
      <p role="status">{t.invalid}</p>
      <Link className="observer-back" href={`${base}/my-application`}>{t.back}</Link>
    </>}
  </div>;
}
