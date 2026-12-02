"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconArrowRight } from "./icons";
import { authoredTitleProps, localePath, type Locale } from "../lib/i18n";
import { fill, type Dictionary } from "../lib/dictionaries";

export type UnitPaper = { id: number; title: string; journal: string; year: string; date: string; subject: string | null };

const FIRST_PAGE = 6;

/**
 * A unit's research as one list, filtered by subject.
 *
 * The subjects (with their counts) are the filter, not a second listing of the
 * same papers. The first six render on the server; "Show all" reveals the rest
 * in place. The unit's papers are a few dozen short records, so they travel
 * with the page rather than costing a second request.
 */
export default function UnitResearch({ papers, locale, t, archiveHref }: { papers: UnitPaper[]; locale: Locale; t: Dictionary["unitPage"]; archiveHref: string }) {
  const [subject, setSubject] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const number = new Intl.NumberFormat(locale);
  const year = new Intl.NumberFormat(locale, { useGrouping: false });

  const subjects = useMemo(() => {
    const tally = new Map<string, number>();
    for (const paper of papers) if (paper.subject) tally.set(paper.subject, (tally.get(paper.subject) ?? 0) + 1);
    return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [papers]);

  const shown = subject ? papers.filter((paper) => paper.subject === subject) : papers;
  const visible = expanded ? shown : shown.slice(0, FIRST_PAGE);
  const choose = (next: string | null) => { setSubject(next); setExpanded(false); };

  return <section className="editorial-wrap editorial-band unit-research" aria-labelledby="unit-research-title">
    <div className="editorial-heading">
      <h2 id="unit-research-title">{t.research}</h2>
      <Link className="text-link" href={archiveHref}>{t.openArchive}<IconArrowRight size={16} /></Link>
    </div>

    {subjects.length > 1 && <div className="unit-chips unit-subjects" role="group" aria-label={t.subjectFilter}>
      <button type="button" className={subject === null ? "is-active" : undefined} aria-pressed={subject === null} onClick={() => choose(null)}>
        {t.allSubjects} <span className="unit-chip-count">{number.format(papers.length)}</span>
      </button>
      {subjects.map(([name, count]) => <button key={name} type="button" className={subject === name ? "is-active" : undefined} aria-pressed={subject === name} onClick={() => choose(name)}>
        <span lang="en" dir="ltr">{name}</span> <span className="unit-chip-count">{number.format(count)}</span>
      </button>)}
    </div>}

    <ul className="editorial-publications unit-papers" aria-live="polite">
      {visible.map((paper) => <li key={paper.id} className="editorial-citation">
        <h3><Link href={localePath(locale, `research/${paper.id}`)} {...authoredTitleProps(paper.title)}>{paper.title}</Link></h3>
        <p>
          <bdi>{paper.journal}</bdi>
          {paper.year && <> · <time dateTime={paper.date || paper.year}>{year.format(Number(paper.year))}</time></>}
          {paper.subject && !subject && <> · <span lang="en" dir="ltr">{paper.subject}</span></>}
        </p>
      </li>)}
    </ul>

    {shown.length > FIRST_PAGE && <button type="button" className="text-link unit-show-all" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
      {expanded ? t.showFewer : fill(t.showAll, { count: number.format(shown.length) })}
    </button>}
  </section>;
}
