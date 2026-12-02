import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "./SiteFooter";
import SiteHeader from "./SiteHeader";
import TitleMotion from "./TitleMotion";
import UnitMasthead from "./UnitMasthead";
import { IconArrowRight } from "./icons";
import { fill, getDictionary } from "../lib/dictionaries";
import { authoredTitleProps, localePath, type Locale } from "../lib/i18n";
import { getResearches } from "../lib/research";
import { getUnitContent } from "../lib/content";
import { pageMetadata } from "../lib/seo";
import { unitForResearchTopicSlug, type UnitId } from "../lib/units";
import "../[locale]/home-editorial.css";
import "./unit-page.css";

/** The two non-hub units. Head & Neck's own pages are the homepage, /topics and /library. */
export type UnitPageId = Exclude<UnitId, "head-neck">;

const RECENT_RESEARCH = 6;
const RECENT_CASES = 6;

export function unitPageMetadata(locale: Locale, unit: UnitPageId): Metadata {
  const seo = getDictionary(locale).seo;
  return unit === "breast"
    ? pageMetadata({ locale, path: "breast", title: seo.breastTitle, description: seo.breastDescription })
    : pageMetadata({ locale, path: "pilonidal", title: seo.pilonidalTitle, description: seo.pilonidalDescription });
}

/**
 * A unit's landing page: what the unit works on, proven by its own published
 * record. Every number is counted from the rows, nothing is typed in. The page
 * renders a fixed handful of entries and links on for the rest, so its cost
 * stays flat as the unit publishes more.
 *
 * `data-unit` on <main> switches the interactive ink to the unit's own
 * (globals.css, "Units"); the header and footer stay the shared hub chrome.
 */
export default async function UnitPage({ locale, unit }: { locale: Locale; unit: UnitPageId }) {
  const dict = getDictionary(locale);
  const t = dict.unitPage;
  const [research, cases] = await Promise.all([getResearches(), getUnitContent(unit)]);
  const papers = research.filter((paper) => unitForResearchTopicSlug(paper.topic?.slug) === unit);
  const firstYear = papers.reduce((earliest, paper) => (paper.year && paper.year < earliest ? paper.year : earliest), papers[0]?.year ?? "");
  const yearFormat = new Intl.NumberFormat(locale, { useGrouping: false });
  const countFormat = new Intl.NumberFormat(locale);

  // The unit's index: each research subtopic with how many papers sit in it,
  // largest first. Subtopic names stay in English in every locale, like the
  // research filters (they are admin-editable; see localizeTopicGroups).
  const subjects = [...papers.reduce((tally, paper) => {
    const name = paper.subtopic?.name ?? paper.topic?.name;
    if (name) tally.set(name, (tally.get(name) ?? 0) + 1);
    return tally;
  }, new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const researchHref = `${localePath(locale, "research")}#${unit}`;
  const intro = unit === "breast" ? t.breastIntro : t.pilonidalIntro;

  return <>
    <a className="skip-link" href="#main-content">{dict.nav.skipToContent}</a>
    <SiteHeader locale={locale} dict={dict} />
    <main id="main-content" className="editorial-home unit-page" data-unit={unit}>
      <UnitMasthead locale={locale} unit={unit} dict={dict} current="overview" />
      <section className="editorial-wrap editorial-hero unit-hero" aria-labelledby="unit-title">
        <div>
          <TitleMotion as="h1" id="unit-title" text={dict.units[unit]} variant="write" immediate delayMs={60} cursor />
          <p className="editorial-intro">{intro}</p>
          {papers.length > 0 && firstYear && <p className="unit-record">{fill(t.publicationsSince, { count: countFormat.format(papers.length), year: yearFormat.format(Number(firstYear)) })}</p>}
          <div className="editorial-actions">
            {papers.length > 0 && <Link className="btn btn-primary" href={researchHref}>{t.browseResearch}<IconArrowRight size={17} /></Link>}
            {unit === "breast" && <Link className="btn btn-outline" href={localePath(locale, "breast-summit")}>{dict.nav.breastSummit}</Link>}
            <Link className="btn btn-outline" href={localePath(locale, "contact")}>{t.contact}</Link>
          </div>
        </div>
        {subjects.length > 0 && <aside className="unit-index" aria-labelledby="unit-index-title">
          <h2 id="unit-index-title">{t.indexTitle}</h2>
          <ol>
            {subjects.map(([name, count]) => <li key={name}>
              <span lang="en" dir="ltr">{name}</span>
              <span className="unit-index-count">{countFormat.format(count)}</span>
            </li>)}
          </ol>
        </aside>}
      </section>

      <div className={`editorial-wrap editorial-band ${cases.length ? "editorial-columns" : "unit-single"}`}>
        {papers.length > 0 && <section aria-labelledby="unit-research-title">
          <div className="editorial-heading">
            <TitleMotion as="h2" id="unit-research-title" text={t.recentResearch} variant="focus" />
          </div>
          <ul className="editorial-publications">
            {papers.slice(0, RECENT_RESEARCH).map((paper) => <li key={paper.id} className="editorial-citation">
              <h3><Link href={localePath(locale, `research/${paper.id}`)} {...authoredTitleProps(paper.title)}>{paper.title}</Link></h3>
              <p><bdi>{paper.journal}</bdi>{paper.year && <> · <time dateTime={paper.date || paper.year}>{yearFormat.format(Number(paper.year))}</time></>}</p>
            </li>)}
          </ul>
          <Link className="text-link" href={researchHref}>{fill(t.allResearch, { count: countFormat.format(papers.length) })}<IconArrowRight size={16} /></Link>
        </section>}

        {cases.length > 0 && <section aria-labelledby="unit-cases-title">
          <div className="editorial-heading">
            <TitleMotion as="h2" id="unit-cases-title" text={t.cases} variant="focus" />
          </div>
          <ul className="editorial-publications">
            {cases.slice(0, RECENT_CASES).map((item) => <li key={item.id} className="editorial-citation">
              <h3><Link href={localePath(locale, `library/${item.slug}`)} {...authoredTitleProps(item.title)}>{item.title}</Link></h3>
              {item.topic && <p><bdi>{item.topic}</bdi></p>}
            </li>)}
          </ul>
        </section>}
      </div>

      <section className="editorial-wrap editorial-band unit-team" aria-labelledby="unit-team-title">
        <TitleMotion as="h2" id="unit-team-title" text={t.teamTitle} variant="focus" />
        <Link className="text-link" href={`${localePath(locale, "about")}#${unit}`}>{fill(t.meetTeam, { unit: dict.units[unit] })}<IconArrowRight size={16} /></Link>
      </section>
    </main>
    <SiteFooter locale={locale} dict={dict} />
  </>;
}
