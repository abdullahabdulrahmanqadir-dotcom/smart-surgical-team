"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OBSERVERSHIP_INTERESTS, OBSERVERSHIP_ROLES, STATUSES, type Applicant, type Interview, type ObservershipStatus, type Placement } from "../lib/observership";
import { observershipCopy } from "../lib/observership-copy";
import { IconSearch, IconUsers } from "./icons";
import "./admin-questions.css";

/**
 * Admin → Inbox → Observership (Owner and Contributors only; the API refuses
 * everyone else). Read-only: every application with its answers and CV, so the
 * team sees what arrives as it does for MDT inquiries. Interviews, offers and
 * certificates are decided in the admissions workspace, which this links to.
 * Shares the patient-question inbox's layout and styles.
 */

type Row = {
  id: string;
  locale: "en" | "ar";
  email: string;
  applicant: Applicant;
  status: ObservershipStatus;
  interview: Interview | null;
  offer: Placement | null;
  cleared_at: string | null;
  completion: string | null;
  created_at: string;
  updated_at: string;
  awards: { id: string; code: string; issued_at: string; revoked_at: string | null }[];
};

type Filter = "new" | "active" | "placed" | "completed" | "closed" | "all";

const GROUPS: Record<Exclude<Filter, "all">, readonly ObservershipStatus[]> = {
  new: ["submitted"],
  active: ["review", "interview", "waitlisted"],
  placed: ["offered", "accepted"],
  completed: ["completed"],
  closed: ["declined", "withdrawn"],
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: "new", label: "New" },
  { id: "active", label: "In review" },
  { id: "placed", label: "Offered or placed" },
  { id: "completed", label: "Completed" },
  { id: "closed", label: "Declined or withdrawn" },
  { id: "all", label: "All" },
];

// Reuses the inbox's status colours: waiting, in progress, done, closed.
const STATUS_TONE: Record<ObservershipStatus, string> = {
  submitted: "new", review: "contacted", interview: "contacted", waitlisted: "contacted",
  offered: "contacted", accepted: "contacted", completed: "answered", declined: "closed", withdrawn: "closed",
};

const COPY = observershipCopy("en");
const statusLabel = (status: ObservershipStatus) => COPY.statuses[STATUSES.indexOf(status)] ?? status;
const roleLabel = (role: string) => COPY.roles[OBSERVERSHIP_ROLES.findIndex((value) => value === role)] ?? role;
const interestLabel = (interest: string) => COPY.areas[OBSERVERSHIP_INTERESTS.findIndex((value) => value === interest)] ?? interest;

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Baghdad" });
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

export default function AdminObservership({ authHeaders, onCountChange }: {
  authHeaders: () => Promise<Record<string, string>>;
  onCountChange?: (waiting: number) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [accepting, setAccepting] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<Filter>("new");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const headersRef = useRef(authHeaders);
  useEffect(() => { headersRef.current = authHeaders; }, [authHeaders]);
  const countRef = useRef(onCountChange);
  useEffect(() => { countRef.current = onCountChange; }, [onCountChange]);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const response = await fetch("/api/admin/observership", { headers: await headersRef.current() });
      const result = await readJson(response);
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Could not load the observership applications.");
      const data = Array.isArray(result.data) ? result.data as Row[] : [];
      setRows(data);
      setAccepting(result.accepting === true);
      countRef.current?.(data.filter((row) => row.status === "submitted").length);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the observership applications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const inFilter = useCallback((row: Row, id: Filter) => id === "all" || GROUPS[id].includes(row.status), []);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(({ id }) => [id, rows.filter((row) => inFilter(row, id)).length])) as Record<Filter, number>, [rows, inFilter]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows
      .filter((row) => inFilter(row, filter))
      .filter((row) => !needle || [row.applicant.firstName, row.applicant.lastName, row.email, row.applicant.institution, row.applicant.country, row.applicant.specialty]
        .some((value) => value.toLowerCase().includes(needle)))
      // New applications are read oldest first; everything else newest first.
      .sort((a, b) => (filter === "new" ? 1 : -1) * a.created_at.localeCompare(b.created_at));
  }, [rows, filter, search, inFilter]);

  const selected = rows.find((row) => row.id === selectedId) ?? null;
  const award = selected?.awards.find((item) => !item.revoked_at) ?? null;

  function select(id: string) {
    setSelectedId(id);
    setDownloadError("");
    window.requestAnimationFrame(() => detailHeading.current?.focus());
  }

  async function downloadCv() {
    if (!selected) return;
    setDownloading(true); setDownloadError("");
    try {
      const response = await fetch(`/api/observership/cv?application=${encodeURIComponent(selected.id)}`, { headers: await headersRef.current() });
      if (!response.ok) throw new Error(response.status === 404 ? "The CV could not be found." : "The CV could not be downloaded. Please try again.");
      const blob = await response.blob();
      const name = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "observership-cv";
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${selected.applicant.lastName}-${name}`.replace(/[^\w.-]+/g, "-");
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "The CV could not be downloaded.");
    } finally {
      setDownloading(false);
    }
  }

  if (loading) return <div className="admin-loading">Loading observership applications...</div>;

  const name = (row: Row) => [row.applicant.title, row.applicant.firstName, row.applicant.lastName].filter(Boolean).join(" ");

  return (
    <div className="aq">
      <p className="aq-lede">
        Applications to the Surgical Observership. The program supervisor schedules interviews, makes offers and issues certificates in the admissions workspace.
        {accepting !== null && <> Applications are currently <b>{accepting ? "open" : "paused"}</b>.</>}
      </p>

      {loadError && <p className="admin-notice is-warning" role="alert"><b aria-hidden="true">!</b>{loadError}</p>}

      <div className="aq-controls">
        <div className="aq-filters" role="tablist" aria-label="Filter observership applications">
          {FILTERS.map(({ id, label }) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? "is-active" : ""} onClick={() => setFilter(id)}>
              {label}{counts[id] > 0 && <span>{counts[id]}</span>}
            </button>
          ))}
        </div>
        <label className="aq-search">
          <IconSearch size={17} />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, institution or country" aria-label="Search observership applications" />
        </label>
      </div>

      <div className="aq-layout">
        <ul className="aq-list" aria-label="Observership applications">
          {visible.length === 0 && <li className="aq-empty">{rows.length === 0 ? "No applications yet." : "Nothing here."}</li>}
          {visible.map((row) => (
            <li key={row.id}>
              <button type="button" className={`aq-row${row.id === selectedId ? " is-selected" : ""}`} aria-current={row.id === selectedId} onClick={() => select(row.id)}>
                <span className="aq-row-head"><b dir="auto">{name(row)}</b></span>
                <span className="aq-row-text">{roleLabel(row.applicant.role)} · <bdi>{row.applicant.institution}</bdi> · {row.applicant.country}</span>
                <span className="aq-row-meta">
                  <span className={`admin-status is-q-${STATUS_TONE[row.status]}`}>{statusLabel(row.status)}</span>
                  <span>{formatDate(row.created_at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <section className="aq-detail" aria-label="Selected observership application">
          {!selected ? (
            <div className="aq-placeholder">
              <IconUsers size={26} />
              <p>Choose an application to read it.</p>
            </div>
          ) : (
            <>
              <header className="aq-detail-head">
                <div>
                  <h2 ref={detailHeading} tabIndex={-1} dir="auto">{name(selected)}</h2>
                  <p>Applied {formatDate(selected.created_at)} · {selected.locale === "ar" ? "Arabic form" : "English form"}</p>
                </div>
                <span className={`admin-status is-q-${STATUS_TONE[selected.status]}`}>{statusLabel(selected.status)}</span>
              </header>

              <dl className="aq-contact">
                <div><dt>Email</dt><dd><span dir="ltr">{selected.email}</span></dd></div>
                <div><dt>Role</dt><dd>{roleLabel(selected.applicant.role)}</dd></div>
                <div><dt>Training stage</dt><dd dir="auto">{selected.applicant.training}</dd></div>
                <div><dt>Specialty or field</dt><dd dir="auto">{selected.applicant.specialty}</dd></div>
                <div><dt>Institution</dt><dd dir="auto">{selected.applicant.institution}</dd></div>
                <div><dt>Country</dt><dd dir="auto">{selected.applicant.country}</dd></div>
                {selected.applicant.affiliation && <div><dt>Affiliated center</dt><dd dir="auto">{selected.applicant.affiliation}</dd></div>}
                {selected.applicant.homeSupervisor && <div><dt>Home supervisor</dt><dd dir="auto">{selected.applicant.homeSupervisor}</dd></div>}
                {selected.applicant.interests.length > 0 && <div><dt>Interests</dt><dd>{selected.applicant.interests.map(interestLabel).join(", ")}</dd></div>}
              </dl>

              <div className="aq-question"><h3>What they hope to learn</h3><p dir="auto">{selected.applicant.goals}</p></div>
              {selected.applicant.bio && <div className="aq-question"><h3>Biography</h3><p dir="auto">{selected.applicant.bio}</p></div>}
              {selected.applicant.publications && <div className="aq-question"><h3>Publications</h3><p dir="auto">{selected.applicant.publications}</p></div>}

              {selected.interview && (
                <div className="aq-question">
                  <h3>Interview</h3>
                  <p>{formatDate(selected.interview.at)} (Sulaymaniyah time)</p>
                  <p dir="auto">{selected.interview.instructions}</p>
                </div>
              )}
              {selected.offer && selected.status !== "review" && (
                <div className="aq-question">
                  <h3>Placement</h3>
                  <p dir="auto">{selected.offer.unit} · {selected.offer.startDate} to {selected.offer.endDate} · supervised by {selected.offer.supervisor}</p>
                  {selected.status === "accepted" && <p className="aq-muted">{selected.cleared_at ? `Visitor clearance recorded ${formatDate(selected.cleared_at)}.` : "Waiting for visitor clearance."}</p>}
                </div>
              )}
              {selected.completion && <div className="aq-question"><h3>Completion evidence</h3><p dir="auto">{selected.completion}</p></div>}
              {selected.status === "completed" && (
                <p className="aq-muted">{award ? `Certificate issued ${formatDate(award.issued_at)}. Verification code ${award.code}.` : "No valid certificate has been issued yet."}</p>
              )}

              {downloadError && <p className="admin-notice is-warning" role="alert"><b aria-hidden="true">!</b>{downloadError}</p>}
              <div className="aq-actions">
                <button type="button" className="btn btn-primary" disabled={downloading} onClick={() => void downloadCv()}>{downloading ? "Downloading..." : "Download CV"}</button>
                <a className="btn btn-outline" href="/en/observership/supervisor">Open admissions workspace</a>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
