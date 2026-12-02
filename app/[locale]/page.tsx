import { Suspense } from "react";
import Link from "next/link";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import ThyroidPlate from "../components/ThyroidPlate";
import TitleMotion from "../components/TitleMotion";
import IntroductionVideo from "../components/IntroductionVideo";
import NewsBanner from "../components/NewsBanner";
import { IconArrowRight } from "../components/icons";
import { authoredTitleProps, isLocale, localePath, type Locale } from "../lib/i18n";
import { fill, getDictionary, type Dictionary } from "../lib/dictionaries";
import { FEATURED_TOPICS } from "../lib/topics";
import { getPublicEvents, eventDateRange, localizeFallbackEvent } from "../lib/events";
import { featuredTeamMembers, getLocalizedTeamGroups } from "../lib/team";
import { getNewsItems, localizedText, newsDate, newsItemShape } from "../lib/news";
import { getResearches } from "../lib/research";
import { profileForMember } from "../lib/team-profiles";

import { UNIT_IDS, UNITS, unitForResearchTopicSlug, type UnitId } from "../lib/units";
import "./home-editorial.css";

async function UpcomingEvents({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const events = await getPublicEvents();
  const upcoming = events
    .filter((event) => event.status === "upcoming")
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 2);

  if (!upcoming.length) return <p className="editorial-empty">{dict.home.noUpcomingEvents}</p>;

  return <ul className="editorial-update-list">{upcoming.map((item) => {
    const event = localizeFallbackEvent(item, dict.eventFallback);
    return (
      <li key={event.slug}>
        <p>{eventDateRange(event, locale)}</p>
        <Link href={localePath(locale, `events/${event.slug}`)} {...authoredTitleProps(event.title)}>
          {event.title}
        </Link>
      </li>
    );
  })}</ul>;
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const active: Locale = isLocale(locale) ? locale : "en";
  const dict = getDictionary(active);
  const t = dict.home;
  const [research, news] = await Promise.all([getResearches(), getNewsItems()]);
  const recentPublications = research.slice(0, 4);
  const publicationYear = new Intl.NumberFormat(active, { useGrouping: false });
  const pinnedNews = news.find((item) => item.pinned);
  const latestNews = news.slice(0, 2);
  const featuredTeam = featuredTeamMembers(getLocalizedTeamGroups(dict.team));
  const founder = profileForMember(featuredTeam[0].name);
  // Paper counts per unit, from the research list this page already loads, so
  // the units band adds no query. Head & Neck's door opens the hub library.
  const papersByUnit = new Map<UnitId, number>();
  for (const paper of research) {
    const unit = unitForResearchTopicSlug(paper.topic?.slug);
    papersByUnit.set(unit, (papersByUnit.get(unit) ?? 0) + 1);
  }
  const unitNumber = new Intl.NumberFormat(active);
  const unitHref = (unit: UnitId) => localePath(active, unit === "head-neck" ? "topics" : UNITS[unit].path);

  return (
    <>
      <a className="skip-link" href="#main-content">{dict.nav.skipToContent}</a>
      <SiteHeader locale={active} dict={dict} />
      <main id="main-content" className="editorial-home">
        <section className="editorial-wrap editorial-hero" aria-labelledby="home-title">
          <div>
            <TitleMotion as="h1" id="home-title" text={t.heroTitle} variant="write" immediate delayMs={60} cursor />
            <p className="editorial-intro">{t.heroIntro}</p>
            <div className="editorial-actions">
              <Link className="btn btn-primary" href={localePath(active, "topics")}>
                {dict.cta.exploreLibrary}<IconArrowRight size={17} />
              </Link>
              <Link className="btn btn-outline" href={localePath(active, "research")}>{t.browseResearch}</Link>
            </div>
            <Link className="editorial-byline" href={localePath(active, founder ? `about/${founder.slug}` : "about")}>
              {t.builtWith}
            </Link>
          </div>
          <ThyroidPlate description={t.anatomyDescription} />
        </section>

        <nav className="editorial-wrap editorial-units" aria-label={dict.units.label}>
          <ul>
            {UNIT_IDS.map((unit) => {
              const papers = papersByUnit.get(unit) ?? 0;
              return <li key={unit} data-unit={unit}>
                <Link href={unitHref(unit)} aria-label={fill(dict.units.open, { unit: dict.units[unit] })}>
                  <strong>{dict.units[unit]}</strong>
                  {papers > 0 && <span>{papers === 1 ? dict.units.paper : fill(dict.units.papers, { count: unitNumber.format(papers) })}</span>}
                  <IconArrowRight size={18} />
                </Link>
              </li>;
            })}
          </ul>
        </nav>

        {pinnedNews && <div className="editorial-announcement">
          <NewsBanner locale={active} item={pinnedNews} t={dict.news} />
        </div>}

        <section className="editorial-wrap editorial-band editorial-topic-band" id="topics" aria-labelledby="topics-heading">
          <div className="editorial-heading">
            <TitleMotion as="h2" id="topics-heading" tabIndex={-1} text={dict.topics.title} variant="curtain" />
            <Link className="text-link" href={localePath(active, "topics")}>{t.viewAllTopics}<IconArrowRight size={16} /></Link>
          </div>
          <ul className="editorial-topics">
            {FEATURED_TOPICS.map((topic) => (
              <li key={topic.slug}>
                <Link href={localePath(active, `topics/${topic.slug}`)}>
                  <strong>
                    {dict.taxonomy[topic.slug as keyof typeof dict.taxonomy] ?? topic.name}
                    <IconArrowRight size={16} />
                  </strong>
                  <span>{dict.taxonomy[`${topic.slug}-blurb` as keyof typeof dict.taxonomy] ?? topic.blurb}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="editorial-updates">
          <div className="editorial-wrap editorial-band editorial-columns editorial-update-columns">
            <section id="research-preview" aria-labelledby="research-preview-heading">
              <TitleMotion as="h2" id="research-preview-heading" text={t.researchTitle} variant="focus" />
              {recentPublications.length > 0 && (
                <ul className="editorial-publications">
                  {recentPublications.map((paper) => (
                    <li key={paper.id} className="editorial-citation">
                      <h3>
                        <Link href={localePath(active, `research/${paper.id}`)} {...authoredTitleProps(paper.title)}>
                          {paper.title}
                        </Link>
                      </h3>
                      <p>
                        <bdi>{paper.journal}</bdi>
                        {paper.date && <> · <time dateTime={paper.date}>{publicationYear.format(Number(paper.year))}</time></>}
                        {paper.topic && <> · <bdi>{dict.taxonomy[paper.topic.slug as keyof typeof dict.taxonomy] ?? paper.topic.name}</bdi></>}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <Link className="text-link" href={localePath(active, "research")}>{t.exploreResearch}<IconArrowRight size={16} /></Link>
            </section>
            <section id="events" aria-labelledby="updates-heading">
              <TitleMotion as="h2" id="updates-heading" text={t.updatesTitle} variant="ink" delayMs={80} />
              <div className="editorial-update-group">
                <h3>{t.newsTitle}</h3>
                <ul className="editorial-update-list">
                  {latestNews.map((item) => {
                    const title = localizedText(active, item.title, item.titleAr).value;
                    const date = newsDate(item.date, active);
                    const external = newsItemShape(item) === "link";
                    return (
                      <li key={item.slug}>
                        {date && <p><time dateTime={item.date}>{date}</time></p>}
                        {external
                          ? <a href={item.linkUrl} target="_blank" rel="noopener noreferrer">
                              <span {...authoredTitleProps(title)}>{title}</span>
                              <span className="visually-hidden"> ({dict.news.opensExternal})</span>
                            </a>
                          : <Link href={localePath(active, `news/${item.slug}`)} {...authoredTitleProps(title)}>{title}</Link>}
                      </li>
                    );
                  })}
                </ul>
                <Link className="text-link" href={localePath(active, "news")}>{t.viewAllNews}<IconArrowRight size={16} /></Link>
              </div>
              <div className="editorial-update-group">
                <h3>{t.eventsTitle}</h3>
                <Suspense fallback={null}><UpcomingEvents locale={active} dict={dict} /></Suspense>
                <Link className="text-link" href={localePath(active, "events")}>{t.viewAllEvents}<IconArrowRight size={16} /></Link>
              </div>
            </section>
          </div>
        </div>

        <div className="editorial-wrap editorial-band" id="library">
          <div className="editorial-columns editorial-team-columns">
            <section id="team" aria-labelledby="team-heading">
              <TitleMotion as="h2" id="team-heading" text={t.introductionTitle} variant="write" />
              <p className="editorial-section-intro">{t.teamIntro}</p>
              <ul className="editorial-team">
                {featuredTeam.map((member) => {
                  const profile = profileForMember(member.name);
                  return (
                    <li key={member.name}>
                      <Link href={localePath(active, profile ? `about/${profile.slug}` : "about")}>
                        <img src={member.portrait} alt="" width={64} height={64} loading="lazy" decoding="async" />
                        <span><strong {...authoredTitleProps(member.name)}>{member.name}</strong><small>{member.credentials}</small></span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link className="text-link" href={localePath(active, "about")}>{t.meetFullTeam}<IconArrowRight size={16} /></Link>
            </section>
            <section className="editorial-introduction" id="introduction" aria-labelledby="introduction-heading">
              <TitleMotion as="h2" id="introduction-heading" text={t.clinicOverview} variant="curtain" delayMs={80} />
              <p className="editorial-section-intro">{t.introductionIntro}</p>
              <IntroductionVideo t={dict.introduction} />
            </section>
          </div>
          <ul className="editorial-credentials">
            <li>{t.proofOperations}</li>
            <li>{t.proofPapers}</li>
            <li>{t.proofSummit}</li>
          </ul>
        </div>
      </main>
      <SiteFooter locale={active} dict={dict} />
    </>
  );
}
