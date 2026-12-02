import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "../../components/SiteHeader";
import ScrollMotion from "../../components/ScrollMotion";
import SiteFooter from "../../components/SiteFooter";
import TitleMotion from "../../components/TitleMotion";
import TopicsExplorer from "../../components/TopicsExplorer";
import { IconArrowRight } from "../../components/icons";
import { LOCALES, isLocale, localePath, type Locale } from "../../lib/i18n";
import { getDictionary } from "../../lib/dictionaries";
import { localizeTopicGroups } from "../../lib/topics";
import { getPublicTopicTree } from "../../lib/topic-tree";
import { getUnitContent } from "../../lib/content";
import { pageMetadata } from "../../lib/seo";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const active: Locale = isLocale(locale) ? locale : "en";
  const dict = getDictionary(active);

  return pageMetadata({ locale: active, path: "topics", title: dict.seo.topicsTitle, description: dict.seo.topicsDescription });
}

export default async function TopicsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const active: Locale = locale;
  // No topic is selected on this route, so no cases are rendered — this page
  // used to fetch and serialise the entire published catalogue in order to
  // display none of it. Each topic is now fetched when the reader opens it.
  const dict = getDictionary(active);
  const groups = localizeTopicGroups(await getPublicTopicTree(), dict.taxonomy);
  const latestCase = (await getUnitContent("head-neck"))[0];

  return (
    <>
      <a className="skip-link" href="#main-content">
        {dict.nav.skipToContent}
      </a>

      <SiteHeader locale={active} dict={dict} />
      <ScrollMotion />

      <main id="main-content">
        <section className="section section-topic-index editorial-topic-index" aria-labelledby="topic-index-heading">
          <div className="topic-index-heading">
            <TitleMotion as="h1" id="topic-index-heading" text={dict.topics.title} variant="curtain" immediate delayMs={60} />
            <Link className="text-link" href={localePath(active, "library")}>
              {dict.libraryIndex.allCases}<IconArrowRight size={16} />
            </Link>
          </div>
          <TopicsExplorer groups={groups} locale={active} t={dict.topics} anatomyLabels={dict.anatomy} initialLatestCase={latestCase} />
        </section>
      </main>

      <SiteFooter locale={active} dict={dict} />
    </>
  );
}
