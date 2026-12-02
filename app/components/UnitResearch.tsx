"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconArrowRight, IconChevronDown } from "./icons";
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
  const [subject, setSubject] = useState("");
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

  return <section className="editorial-wrap editorial-band unit-research" aria-labelledby="unit-research-title">
    <div className="editorial-heading">
      <h2 id="unit-research-title">{t.research}</h2>
      <Link className="text-link unit-research-archive" href={archiveHref}>{t.openArchive}<IconArrowRight size={16} /></Link>
    </div>

    <div className="unit-research-panel">
      <div className="unit-research-toolbar">
        {subjects.length > 0 && <div className="unit-subject-field">
          <label htmlFor="unit-research-subject">{t.subjectFilter}</label>
          <div className="unit-subject-select">
            <select id="unit-research-subject" value={subject} onChange={(event) => {
              setSubject(event.target.value);
              setExpanded(false);
            }}>
              <option value="">{t.allSubjects} ({number.format(papers.length)})</option>
              {subjects.map(([name, count]) => <option key={name} value={name} lang="en" dir="ltr">
                {name} ({number.format(count)})
              </option>)}
            </select>
            <IconChevronDown size={19} />
          </div>
        </div>}
        <p className="unit-research-count" role="status">{fill(t.researchResults, {
          visible: number.format(visible.length),
          total: number.format(shown.length),
        })}</p>
      </div>

      <ul id="unit-research-papers" className="editorial-publications unit-papers">
        {visible.map((paper) => <li key={paper.id} className="editorial-citation">
          <h3><Link href={localePath(locale, `research/${paper.id}`)} {...authoredTitleProps(paper.title)}>{paper.title}</Link></h3>
          <p className="unit-paper-meta">
            <span>
              <bdi>{paper.journal}</bdi>
              {/^[0-9]{4}$/.test(paper.year) && <> · <time dateTime={paper.date || paper.year}>{year.format(Number(paper.year))}</time></>}
            </span>
            {paper.subject && !subject && <bdi className="unit-paper-subject" lang="en">{paper.subject}</bdi>}
          </p>
        </li>)}
      </ul>

      {shown.length > FIRST_PAGE && <div className="unit-research-footer">
        <button type="button" className="unit-show-all" aria-expanded={expanded} aria-controls="unit-research-papers" onClick={() => setExpanded((open) => !open)}>
          {expanded ? t.showFewer : fill(t.showAll, { count: number.format(shown.length) })}
          <IconChevronDown size={16} />
        </button>
      </div>}
    </div>
  </section>;
}
