import type { Metadata } from "next";
import SiteFooter from "./SiteFooter";
import SiteHeader from "./SiteHeader";
import TitleMotion from "./TitleMotion";
import UnitMasthead from "./UnitMasthead";
import CaseCard, { type LibraryItem } from "./CaseCard";
import CaseLibraryExplorer from "./CaseLibraryExplorer";
import type { UnitPageId } from "./UnitPage";
import { getUnitContent } from "../lib/content";
import { fill, getDictionary } from "../lib/dictionaries";
import type { Locale } from "../lib/i18n";
import { pageMetadata } from "../lib/seo";
import { getUnitTopicGroup } from "../lib/topic-tree";
import { UNITS } from "../lib/units";

export function unitCasesMetadata(locale: Locale, unit: UnitPageId): Metadata {
  const seo = getDictionary(locale).seo;
  const path = `${UNITS[unit].path}/cases`;
  return unit === "breast"
    ? pageMetadata({ locale, path, title: seo.breastCasesTitle, description: seo.breastCasesDescription })
    : pageMetadata({ locale, path, title: seo.pilonidalCasesTitle, description: seo.pilonidalCasesDescription });
}

/**
 * A unit's own case library: every published case of the unit, newest first,
 * searchable and filtered by the unit's subtopics and publication year. The
 * same explorer and cards as the Head & Neck library (/library), which lists
 * only Head & Neck cases.
 *
 * A case filed under several subtopics matches each of them. The year is the
 * year the case was published on the site, not the year of the operation.
 */
export default async function UnitCasesPage({ locale, unit }: { locale: Locale; unit: UnitPageId }) {
  const dict = getDictionary(locale);
  const t = dict.unitPage;
  const unitName = dict.units[unit];
  const [cards, group] = await Promise.all([getUnitContent(unit), getUnitTopicGroup(unit)]);
  const subTopics = group?.subTopics ?? [];
  const subTopicIndex = new Map(subTopics.map((topic) => [topic.slug, topic] as const));
  const yearFormat = new Intl.NumberFormat(locale, { useGrouping: false });
  const dateFormat = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" });

  const items = cards
    .slice()
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))
    .map((card) => {
      const filed = card.topics.map(({ slug }) => subTopicIndex.get(slug)).filter((topic) => topic !== undefined);
      const name = filed[0]?.name ?? group?.name ?? card.topic;
      const item: LibraryItem = {
        ...card,
        subTopic: name,
        subTopicNames: filed.length ? filed.map((topic) => topic.name) : [name],
        imageIcon: filed[0]?.imageIcon ?? group?.imageIcon,
        date: card.publishedAt ? dateFormat.format(new Date(card.publishedAt)) : dict.topics.recentlyAdded,
        hasVideo: card.kind === "video" || card.kind === "webinar_recording",
      };
      return {
        slug: card.slug,
        topicSlugs: filed.map((topic) => topic.slug),
        year: card.publishedAt?.slice(0, 4),
        searchText: [card.title, card.summary, ...card.topics.map((topic) => topic.name)].join(" ").toLocaleLowerCase(),
        card: <CaseCard item={item} icon={group?.icon ?? "oncology"} t={dict.topics} locale={locale} />,
      };
    });

  const used = new Set(items.flatMap(({ topicSlugs }) => topicSlugs));
  const filterTopics = subTopics.filter(({ slug }) => used.has(slug)).map(({ slug, name }) => ({ value: slug, label: name }));
  const years = [...new Set(items.map(({ year }) => year).filter((year) => year !== undefined))]
    .sort((a, b) => b.localeCompare(a))
    .map((year) => ({ value: year, label: yearFormat.format(Number(year)) }));
  const count = new Intl.NumberFormat(locale).format(items.length);

  return <>
    <a className="skip-link" href="#main-content">{dict.nav.skipToContent}</a>
    <SiteHeader locale={locale} dict={dict} />
    <UnitMasthead locale={locale} unit={unit} dict={dict} current="cases" />
    <main id="main-content" className="library-index" data-unit={unit}>
      <header className="library-index-head">
        <div>
          <TitleMotion as="h1" text={fill(t.casesTitle, { unit: unitName })} variant="focus" immediate delayMs={60} />
          <p>{fill(t.casesIntro, { unit: unitName })}</p>
        </div>
      </header>

      {items.length ? (
        <CaseLibraryExplorer entries={items} topics={filterTopics} years={years}
          topicLabels={{ label: dict.topics.subtopic, all: dict.topics.allSubtopics }}
          totalLabel={items.length === 1 ? dict.libraryIndex.countOne : fill(dict.libraryIndex.countMany, { count })}
          t={dict.libraryIndex} labels={dict.topics} />
      ) : (
        <div className="events-empty">
          <h2>{dict.libraryIndex.empty}</h2>
          <p>{dict.libraryIndex.emptyBody}</p>
        </div>
      )}
    </main>
    <SiteFooter locale={locale} dict={dict} />
  </>;
}
