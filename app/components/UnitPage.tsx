import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "./SiteFooter";
import SiteHeader from "./SiteHeader";
import TitleMotion from "./TitleMotion";
import UnitMasthead from "./UnitMasthead";
import UnitResearch, { type UnitPaper } from "./UnitResearch";
import TeamSilhouette from "./TeamSilhouette";
import CardArt from "./CardArt";
import { IconArrowRight } from "./icons";
import { fill, getDictionary } from "../lib/dictionaries";
import { authoredTitleProps, localePath, type Locale } from "../lib/i18n";
import { getResearches } from "../lib/research";
import { getUnitContent } from "../lib/content";
import { pageMetadata } from "../lib/seo";
import { getLocalizedTeamGroups, type TeamGroupKey } from "../lib/team";
import { TOPIC_GROUPS } from "../lib/topics";
import { getUnitSubtopics } from "../lib/topic-tree";
import { SUMMIT, summitPhase } from "../lib/breast-summit";
import { unitForResearchTopicSlug, type UnitId } from "../lib/units";
import "../[locale]/home-editorial.css";
import "./unit-page.css";

/** The two non-hub units. Head & Neck's own pages are the homepage, /topics and /library. */
export type UnitPageId = Exclude<UnitId, "head-neck">;

/** Albums shown per subtopic before its "Show all": one row of the grid. */
const ALBUMS = 3;
const SAMPLE_ALBUMS = 3;
const SURGEON_GROUPS = new Set<TeamGroupKey>(["leadership", "head-neck-surgeons", "breast-surgeons"]);

export function unitPageMetadata(locale: Locale, unit: UnitPageId): Metadata {
  const seo = getDictionary(locale).seo;
  return unit === "breast"
    ? pageMetadata({ locale, path: "breast", title: seo.breastTitle, description: seo.breastDescription })
    : pageMetadata({ locale, path: "pilonidal", title: seo.pilonidalTitle, description: seo.pilonidalDescription });
}

/**
 * A unit's page: its surgeons, its research (one list, filtered by subject),
 * its case albums, and how to reach its clinic. Every number is counted from
 * the records. The page renders a fixed handful of entries and links on for
 * the rest, so its cost stays flat as the unit publishes more.
 *
 * The albums are grouped by the unit's subtopics, in the admin's order; a case
 * filed under several sits in the first, and one filed only under the unit
 * itself goes in a closing "Other cases" group, so every case appears once.
 *
 * Until the unit publishes a case, the albums section shows clearly labelled
 * sample albums (owner's decision, 2026-12-02): typographic covers, no
 * photographs, no links, and gone as soon as a real case exists.
 *
 * `data-unit` on <main> switches the interactive ink to the unit's own
 * (globals.css, "Units"); the header and footer stay the shared hub chrome.
 */
export default async function UnitPage({ locale, unit }: { locale: Locale; unit: UnitPageId }) {
  const dict = getDictionary(locale);
  const t = dict.unitPage;
  const unitName = dict.units[unit];
  const [research, cases, subtopics] = await Promise.all([getResearches(), getUnitContent(unit), getUnitSubtopics(unit)]);

  const papers: UnitPaper[] = research
    .filter((paper) => unitForResearchTopicSlug(paper.topic?.slug) === unit)
    .map((paper) => ({ id: paper.id, title: paper.title, journal: paper.journal, year: paper.year, date: paper.date, subject: paper.subtopic?.name ?? paper.topic?.name ?? null }));
  const firstYear = papers.reduce((earliest, paper) => (paper.year && paper.year < earliest ? paper.year : earliest), papers[0]?.year ?? "");
  const yearFormat = new Intl.NumberFormat(locale, { useGrouping: false });
  const countFormat = new Intl.NumberFormat(locale);

  // The unit's people, from the shared roster.
  const groups = getLocalizedTeamGroups(dict.team);
  const inUnit = groups.flatMap((group) => group.members.map((member) => ({ member, surgeon: SURGEON_GROUPS.has(group.key) })))
    .filter(({ member }) => member.units.includes(unit));
  const surgeons = inUnit.filter(({ surgeon }) => surgeon).map(({ member }) => member);
  const surgeonNames = new Set(surgeons.map((member) => member.name));
  const otherStaff = [...new Map(inUnit.filter(({ member }) => !surgeonNames.has(member.name))
    .map(({ member }) => [member.name, member])).values()];
  const clinicStaff = unit === "pilonidal" ? otherStaff : [];
  const memberName = (member: typeof surgeons[number]) => member.displayName ?? member.name;

  // Sample albums are named after the unit's own case subtopics.
  const sampleSubjects = (TOPIC_GROUPS.find((group) => group.unit === unit)?.subTopics ?? []).slice(0, SAMPLE_ALBUMS).map((topic) => topic.name);

  // The subtopic heading names each group, so a card no longer repeats it.
  const albumCard = (item: (typeof cases)[number]) => <li key={item.id}>
    <Link className="unit-album" href={localePath(locale, `library/${item.slug}`)}>
      <div className="unit-album-cover"><CardArt item={item} labels={{ before: dict.media.beforeLabel, after: dict.media.afterLabel }} /></div>
      <strong {...authoredTitleProps(item.title)}>{item.title}</strong>
    </Link>
  </li>;

  const placed = new Set<string>();
  const albumGroups = subtopics.map((topic) => {
    const items = cases.filter((item) => !placed.has(item.id) && item.topics.some(({ slug }) => slug === topic.slug));
    items.forEach((item) => placed.add(item.id));
    return { slug: topic.slug, name: topic.name, items };
  });
  const unfiled = cases.filter((item) => !placed.has(item.id));
  if (unfiled.length) albumGroups.push({ slug: "other", name: t.albumsOther, items: unfiled });

  const teamHref = `${localePath(locale, "about")}#${unit}`;
  const archiveHref = `${localePath(locale, "research")}#${unit}`;
  const intro = unit === "breast" ? t.breastIntro : t.pilonidalIntro;
  const showSummit = unit === "breast" && summitPhase() !== "past";
  const summitDates = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Baghdad" })
    .formatRange(new Date(`${SUMMIT.startDate}T12:00:00+03:00`), new Date(`${SUMMIT.endDate}T12:00:00+03:00`));

  return <>
    <a className="skip-link" href="#main-content">{dict.nav.skipToContent}</a>
    <SiteHeader locale={locale} dict={dict} />
    <UnitMasthead locale={locale} unit={unit} dict={dict} current="overview" />
    <main id="main-content" className="editorial-home unit-page" data-unit={unit}>
      <section className="editorial-wrap editorial-hero unit-hero" aria-labelledby="unit-title">
        <div>
          <TitleMotion as="h1" id="unit-title" text={unitName} variant="write" immediate delayMs={60} cursor />
          <p className="editorial-intro">{intro}</p>
          {papers.length > 0 && firstYear && <p className="unit-record">{fill(t.publicationsSince, { count: countFormat.format(papers.length), year: yearFormat.format(Number(firstYear)) })}</p>}
          <div className="editorial-actions">
            <Link className="btn btn-primary" href={localePath(locale, "ask")}>{fill(t.askTeam, { unit: unitName })}<IconArrowRight size={17} /></Link>
            <a className="btn btn-outline" href="#clinic">{t.clinicAndHours}</a>
          </div>
        </div>

        {surgeons.length > 0 && <aside className="unit-surgeons" aria-labelledby="unit-surgeons-title">
          <h2 id="unit-surgeons-title">{unit === "pilonidal" ? t.pilonidalTeam : t.surgeons}</h2>
          {/* The head of the unit has a row of their own; the other surgeons follow as one even row. */}
          <ul className="unit-surgeon-lead">
            {surgeons.slice(0, 1).map((member) => <li key={member.name}>
              <div className="unit-surgeon-photo">{member.portrait
                ? <img src={member.portrait} alt="" decoding="async" />
                : <TeamSilhouette label={dict.team.noPhoto} />}</div>
              <div><p {...authoredTitleProps(memberName(member))}>{memberName(member)}</p><span>{member.role}</span></div>
            </li>)}
          </ul>
          {surgeons.length > 1 && <ul className="unit-surgeon-row" style={{ "--surgeons": Math.min(surgeons.length - 1, 4) } as React.CSSProperties}>
            {surgeons.slice(1).map((member) => <li key={member.name}>
              <div className="unit-surgeon-photo">{member.portrait
                ? <img src={member.portrait} alt="" loading="lazy" decoding="async" />
                : <TeamSilhouette label={dict.team.noPhoto} />}</div>
              <p {...authoredTitleProps(memberName(member))}>{memberName(member)}</p>
              <span>{member.role}</span>
            </li>)}
          </ul>}
          {clinicStaff.length > 0 && <div className="unit-clinic-team">
            <h3 id="unit-clinic-team-title">{t.clinicTeam}</h3>
            <ul aria-labelledby="unit-clinic-team-title">
              {clinicStaff.map((member) => <li key={member.name}>
                <div className="unit-surgeon-photo">{member.portrait
                  ? <img src={member.portrait} alt="" loading="lazy" decoding="async" />
                  : <TeamSilhouette label={dict.team.noPhoto} />}</div>
                <div>
                  <p><bdi {...authoredTitleProps(memberName(member))}>{memberName(member)}</bdi></p>
                  {member.credentials && <span><bdi>{member.credentials}</bdi></span>}
                </div>
              </li>)}
            </ul>
          </div>}
          <p className="unit-surgeons-more">
            {otherStaff.length > 0 && clinicStaff.length === 0 && <>{fill(t.withStaff, { count: countFormat.format(otherStaff.length) })} · </>}
            <Link href={teamHref}>{fill(t.meetTeam, { unit: unitName })}</Link>
          </p>
        </aside>}
      </section>

      {papers.length > 0 && <UnitResearch papers={papers} locale={locale} t={t} archiveHref={archiveHref} />}

      <section className="editorial-wrap editorial-band unit-albums" aria-labelledby="unit-albums-title">
        <div className="editorial-heading">
          <h2 id="unit-albums-title">{t.albums}</h2>
        </div>
        {cases.length > 0
          ? <>
            {albumGroups.filter((group) => group.items.length > 0).map((group) => <section key={group.slug} className="unit-album-group" aria-labelledby={`albums-${group.slug}`}>
              <h3 id={`albums-${group.slug}`}>
                <span {...(group.slug === "other" ? {} : authoredTitleProps(group.name))}>{group.name}</span>
                <span className="unit-album-count">{countFormat.format(group.items.length)}</span>
              </h3>
              <ul className="unit-album-grid">{group.items.slice(0, ALBUMS).map(albumCard)}</ul>
              {/* The rest open in place. A native <details> needs no script, and
                  this is the only list of the unit's cases, so none may be left
                  unreachable behind a fixed first row. */}
              {group.items.length > ALBUMS && <details className="unit-albums-more">
                <summary className="text-link">{fill(t.showAll, { count: countFormat.format(group.items.length) })}</summary>
                <ul className="unit-album-grid">{group.items.slice(ALBUMS).map(albumCard)}</ul>
              </details>}
            </section>)}
          </>
          : <>
            <p className="unit-sample-note">{t.sampleNote}</p>
            <ul className="unit-album-grid">
              {sampleSubjects.map((subject) => <li key={subject}>
                <div className="unit-album is-sample">
                  <div className="unit-album-cover unit-album-sample-cover" aria-hidden="true"><span lang="en" dir="ltr">{subject}</span></div>
                  <em className="unit-sample-badge">{t.sampleBadge}</em>
                  <span>{t.samplePhotos}</span>
                </div>
              </li>)}
            </ul>
          </>}
      </section>

      <section className={`editorial-wrap editorial-band unit-visit${showSummit ? "" : " is-single"}`} aria-label={t.clinic}>
        {showSummit && <Link className="unit-summit" href={localePath(locale, "breast-summit")}>
          <span className="unit-visit-label">{t.summitLabel}</span>
          <strong>{dict.summit.title}</strong>
          <span>{summitDates} · Smart Health Tower</span>
        </Link>}
        <div className="unit-clinic" id="clinic">
          <span className="unit-visit-label">{t.clinic}</span>
          <strong>{dict.footer.hours}</strong>
          <span>{dict.footer.address}</span>
          <p>
            <Link className="text-link" href={localePath(locale, "ask")}>{t.askQuestion}<IconArrowRight size={16} /></Link>
            <Link className="text-link" href={localePath(locale, "contact")}>{t.contactDirections}<IconArrowRight size={16} /></Link>
          </p>
        </div>
      </section>
    </main>
    <SiteFooter locale={locale} dict={dict} />
  </>;
}


