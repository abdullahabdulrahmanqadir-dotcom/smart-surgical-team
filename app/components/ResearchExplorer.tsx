"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconArrowRight, IconSearch } from "./icons";
import { localePath, type Locale } from "../lib/i18n";
import ResearchCover from "./ResearchCover";
import FilterSelect from "./FilterSelect";
import TitleMotion from "./TitleMotion";
import type { Publication, ResearchTopicTree } from "../lib/research";
import { fill, type Dictionary } from "../lib/dictionaries";
import { UNIT_IDS, UNIT_VIEW_EVENT, isUnitId, unitForResearchTopicSlug, type UnitId } from "../lib/units";

const PAGE_SIZE = 9;
const RESEARCH_VIEW_KEY = "sst-research-view";

type UnitChoice = "all" | UnitId;

/** The unit a paper belongs to: the unit of its top-level research topic. */
const unitOf = (paper: Publication) => unitForResearchTopicSlug(paper.topic?.slug);

/** A unit in the URL fragment (#breast), which links from the unit pages use. */
function unitFromHash(hash: string): UnitChoice | undefined {
  const value = hash.replace(/^#/, "");
  return isUnitId(value) ? value : undefined;
}

export default function ResearchExplorer({ publications, topics, locale, t, unitNames }: { publications: Publication[]; topics: ResearchTopicTree[]; locale: Locale; t: Dictionary["research"]; unitNames: Dictionary["units"] }) {
  const [unit, setUnit] = useState<UnitChoice>("all");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("all");
  const [topic, setTopic] = useState("all");
  const [subtopic, setSubtopic] = useState("all");
  const [page, setPage] = useState(1);
  const searchInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The page number and filters live in the URL, so opening a paper and coming
  // back returns to the same page of results rather than resetting to the
  // first. Reading them after mount (rather than in the initial state) keeps
  // the server and client markup identical; `restored` stops the sync below
  // from writing the defaults over the URL before that read happens.
  // The breadcrumb and "Back to all research" links point at the bare
  // /research path, so the URL alone cannot carry the reader back to where
  // they were. The last view is kept for the tab so those links land on it
  // too; it is deliberately per-tab, so a fresh visit starts clean.
  const [restored, setRestored] = useState(false);
  /* eslint-disable react-hooks/set-state-in-effect -- Restore the browser-only view after hydration, keeping the server and first client render in sync. */
  useEffect(() => {
    let search = window.location.search;
    let hash = window.location.hash;
    if (!search && !hash) {
      let saved = "";
      try { saved = sessionStorage.getItem(RESEARCH_VIEW_KEY) ?? ""; } catch { /* storage unavailable */ }
      [search, hash = ""] = saved.split("#");
      if (hash) hash = `#${hash}`;
    }
    const savedUnit = unitFromHash(hash);
    if (savedUnit) setUnit(savedUnit);
    const params = new URLSearchParams(search);
    const savedPage = Number(params.get("page"));
    if (Number.isSafeInteger(savedPage) && savedPage > 1) setPage(savedPage);
    const savedQuery = params.get("q");
    if (savedQuery) setQuery(savedQuery);
    const savedYear = params.get("year");
    if (savedYear) setYear(savedYear);
    const savedTopic = params.get("topic");
    if (savedTopic) setTopic(savedTopic);
    const savedSubtopic = params.get("subtopic");
    if (savedSubtopic) setSubtopic(savedSubtopic);
    setRestored(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */
  // A unit link clicked while already on this page (the header's unit tabs,
  // or a unit page's "all research" link) changes only the fragment.
  useEffect(() => {
    const follow = () => {
      const next = unitFromHash(window.location.hash);
      if (!next) return;
      setUnit(next); setTopic("all"); setSubtopic("all"); setPage(1);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  useEffect(() => {
    if (!restored) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (year !== "all") params.set("year", year);
    if (topic !== "all") params.set("topic", topic);
    if (subtopic !== "all") params.set("subtopic", subtopic);
    if (page > 1) params.set("page", String(page));
    const search = params.toString();
    // The unit rides in the fragment, not the query, so /research#breast is
    // still the cached public document.
    const view = `${search ? `?${search}` : ""}${unit !== "all" ? `#${unit}` : ""}`;
    window.history.replaceState(null, "", view || window.location.pathname);
    window.dispatchEvent(new Event(UNIT_VIEW_EVENT));
    try { sessionStorage.setItem(RESEARCH_VIEW_KEY, view); } catch { /* storage unavailable */ }
  }, [restored, unit, query, year, topic, subtopic, page]);
  const unitCounts = useMemo(() => {
    const counts = new Map<UnitId, number>();
    for (const paper of publications) counts.set(unitOf(paper), (counts.get(unitOf(paper)) ?? 0) + 1);
    return counts;
  }, [publications]);
  // Only units that hold a paper get a chip; with one unit there is nothing to choose.
  const unitChoices = UNIT_IDS.filter((id) => (unitCounts.get(id) ?? 0) > 0);
  const inUnit = useMemo(() => (unit === "all" ? publications : publications.filter((paper) => unitOf(paper) === unit)), [publications, unit]);
  const years = [...new Set(inUnit.map((paper) => paper.year))].sort((a, b) => b.localeCompare(a));
  // Only topics that actually hold a published paper: an empty option in a
  // filter is a dead end, and the admin can create a topic before filing
  // anything under it.
  const filledSlugs = useMemo(() => new Set(inUnit.flatMap((paper) => [paper.topic?.slug, paper.subtopic?.slug].filter(Boolean) as string[])), [inUnit]);
  const topicOptions = topics.filter((option) => filledSlugs.has(option.slug));
  const subtopicOptions = (topicOptions.find((option) => option.slug === topic)?.subtopics ?? []).filter((option) => filledSlugs.has(option.slug));
  const dateLabel = (paper: Publication) => {
    const parsed = new Date(`${paper.date}T00:00:00`);
    return Number.isNaN(parsed.valueOf()) ? paper.year : new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(parsed);
  };
  const results = useMemo(() => inUnit.filter((paper) => {
    const needle = query.trim().toLowerCase();
    return (year === "all" || paper.year === year)
      && (topic === "all" || paper.topic?.slug === topic)
      && (subtopic === "all" || paper.subtopic?.slug === subtopic)
      && (!needle || `${paper.title} ${paper.authors} ${paper.abstract}`.toLowerCase().includes(needle));
  }), [inUnit, query, year, topic, subtopic]);
  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageWindowStart = Math.min(Math.max(1, safePage - 2), Math.max(1, totalPages - 4));
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, index) => pageWindowStart + index);
  const displayed = results.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  // Mirrors the case library: the archive total sits beside the "Filter by"
  // label, and a summary strip appears the moment a filter narrows it, so the
  // reader always knows how much of the archive they are looking at.
  const filtersAreActive = query.trim().length > 0 || year !== "all" || topic !== "all" || subtopic !== "all";
  const resetFilters = () => {
    setQuery("");
    setYear("all");
    setTopic("all");
    setSubtopic("all");
    setPage(1);
    searchInput.current?.focus();
  };
  // Changing the topic strands any subtopic chosen under the previous one, so
  // it clears rather than silently filtering everything down to nothing.
  const changeTopic = (value: string) => { setTopic(value); setSubtopic("all"); setPage(1); };
  // A unit narrows the topic list, so a topic from another unit cannot survive it.
  const changeUnit = (value: UnitChoice) => { setUnit(value); setTopic("all"); setSubtopic("all"); setYear("all"); setPage(1); };
  const updateQuery = (value: string) => { setQuery(value); setPage(1); };
  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    heading.current?.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("publications")?.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  };

  return <section className="research-archive" id="publications" aria-labelledby="publications-heading">
    <div className="research-archive-heading">
      <h1 id="publications-heading" ref={heading} tabIndex={-1}>
        <TitleMotion as="span" text={t.publications} variant="write" immediate delayMs={60} cursor />
      </h1>
    </div>
    {unitChoices.length > 1 && <div className="unit-chips" role="group" aria-label={t.unitFilter}>
      <button type="button" className={unit === "all" ? "is-active" : undefined} aria-pressed={unit === "all"} onClick={() => changeUnit("all")}>
        {unitNames.all} <span className="unit-chip-count">{publications.length}</span>
      </button>
      {unitChoices.map((id) => <button key={id} type="button" data-unit={id} className={unit === id ? "is-active" : undefined} aria-pressed={unit === id} onClick={() => changeUnit(id)}>
        {unitNames[id]} <span className="unit-chip-count">{unitCounts.get(id)}</span>
      </button>)}
    </div>}
    <div className={`research-filters${filtersAreActive ? " has-active-filters" : ""}`}>
      <div className="content-filter-header">
        <span className="content-filter-label">{t.filterBy}</span>
        <span className="content-filter-total" aria-live="polite">{fill(inUnit.length === 1 ? t.publicationCount : t.publicationCountPlural, { count: inUnit.length })}</span>
      </div>
      <div className="research-controls" aria-label={t.filterPublications}>
        <label className="research-search"><span>{t.searchPublications}</span><span className="research-search-field"><IconSearch size={18}/><input ref={searchInput} type="search" dir="auto" value={query} onChange={(event) => updateQuery(event.target.value)} placeholder={t.searchPlaceholder} /></span></label>
        <FilterSelect className="research-filter-control" label={t.topic} value={topic} onChange={changeTopic} options={[{ value: "all", label: t.allTopics }, ...topicOptions.map((option) => ({ value: option.slug, label: option.name }))]} />
        <FilterSelect className="research-filter-control" label={t.subtopic} value={subtopic} disabled={topic === "all" || !subtopicOptions.length} onChange={(value) => { setSubtopic(value); setPage(1); }} options={[{ value: "all", label: t.allSubtopics }, ...subtopicOptions.map((option) => ({ value: option.slug, label: option.name }))]} />
        <FilterSelect className="research-filter-control" label={t.year} value={year} onChange={(value) => { setYear(value); setPage(1); }} options={[{ value: "all", label: t.allYears }, ...years.map((value) => ({ value, label: value }))]} />
      </div>
      <div className={filtersAreActive ? "content-filter-summary" : "visually-hidden"}>
        <p role="status">{filtersAreActive ? fill(t.filteredResults, { count: results.length, total: inUnit.length }) : ""}</p>
        {filtersAreActive && (
          <button className="content-clear-filters" type="button" onClick={resetFilters}>{t.clearAll}</button>
        )}
      </div>
    </div>
    <div className="research-card-grid">{displayed.map((paper) => <Link className="research-card research-card-link" href={localePath(locale, `research/${paper.id}`)} key={paper.id}>
      <ResearchCover title={paper.title} label={paper.topic?.name ?? t.unfiled} palette={paper.palette} paletteKey={paper.journal}/>
      <div className="research-card-copy"><p className="research-authors">{paper.authors}</p><div className="research-card-footer"><p className="research-card-date">{dateLabel(paper)}</p><span className="research-read">{t.readResearch} <IconArrowRight size={16}/></span></div></div>
    </Link>)}</div>
    {totalPages > 1 && <nav className="research-pagination" aria-label={t.publicationPages}><button type="button" onClick={() => goToPage(Math.max(1, safePage - 1))} disabled={safePage === 1}>{t.previous}</button>{pageNumbers.map((number) => <button key={number} type="button" className={number === safePage ? "is-current" : ""} onClick={() => goToPage(number)} aria-current={number === safePage ? "page" : undefined}>{number}</button>)}<button type="button" onClick={() => goToPage(Math.min(totalPages, safePage + 1))} disabled={safePage === totalPages}>{t.next}</button></nav>}
    {!results.length && <div className="research-empty"><h3>{t.noMatches}</h3><button type="button" onClick={resetFilters}>{t.clearFilters}</button></div>}
  </section>;
}
