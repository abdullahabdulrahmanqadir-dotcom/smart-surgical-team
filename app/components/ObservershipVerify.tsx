"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Locale } from "../lib/i18n";
import { validId } from "../lib/observership";
import { observershipCopy } from "../lib/observership-copy";

type Verification = { status: "unknown" | "revoked" } |
  { status: "valid"; name: string; unit: string; startDate: string; endDate: string; issued: string };

export default function ObservershipVerify({ locale }: { locale: Locale }) {
  const t = observershipCopy(locale);
  const [result, setResult] = useState<Verification>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function verify(code: string) {
    setError("");
    setResult(undefined);
    setBusy(true);
    try {
      const response = await fetch("/api/observership/verify", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }),
      });
      if (!response.ok) throw new Error(response.status === 429 ? "too_many" : "unavailable");
      setResult(await response.json() as Verification);
    } catch (problem) {
      setError(problem instanceof Error && problem.message === "too_many" ? "too_many" : "unavailable");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const code = window.location.hash.slice(1);
    if (!validId(code)) return;
    history.replaceState(history.state, "", location.pathname);
    void Promise.resolve().then(() => verify(code));
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void verify(String(new FormData(event.currentTarget).get("code") ?? "").trim());
  }
  return <div className="observer-board">
    <form onSubmit={submit} className="observer-form observer-card">
      <label className="observer-field">{t.code}<input className="observer-code" name="code" required maxLength={36} autoComplete="off" /></label>
      <button className="btn btn-primary" disabled={busy}>{busy ? t.loading : t.verify}</button>
    </form>
    <div aria-live="polite">
      {error && <p className="observer-errors">{error === "too_many" ? t.errors.too_many : t.errors.unavailable}</p>}
      {result && <article className="observer-card">
        <h2>{t[result.status]}</h2>
        {result.status === "valid" && <dl>
          <dt>Smart Surgical Team</dt><dd>{result.name}</dd>
          <dt>{t.unit}</dt><dd>{result.unit}</dd>
          <dt>{t.from}</dt><dd dir="ltr">{result.startDate}</dd>
          <dt>{t.to}</dt><dd dir="ltr">{result.endDate}</dd>
          <dt>{t.issued}</dt><dd dir="ltr">{result.issued}</dd>
        </dl>}
      </article>}
    </div>
  </div>;
}
