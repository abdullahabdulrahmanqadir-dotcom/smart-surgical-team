import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteFooter from "../../components/SiteFooter";
import SiteHeader from "../../components/SiteHeader";
import ScrollMotion from "../../components/ScrollMotion";
import TitleMotion from "../../components/TitleMotion";
import { fill, getDictionary } from "../../lib/dictionaries";
import { authoredTitleProps, isLocale, localePath, type Locale } from "../../lib/i18n";
import { getLocalizedTeamGroups } from "../../lib/team";
import { pageMetadata } from "../../lib/seo";
import JsonLd from "../../components/JsonLd";
import { teamGraph } from "../../lib/structured-data";
import { profileForMember } from "../../lib/team-profiles";
import TeamSilhouette from "../../components/TeamSilhouette";
import TeamUnitFilter from "../../components/TeamUnitFilter";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const active: Locale = isLocale(locale) ? locale : "en";
  const dict = getDictionary(active);
  return pageMetadata({ locale: active, path: "about", title: dict.seo.aboutTitle, description: dict.seo.aboutDescription });
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const active: Locale = locale;
  const dict = getDictionary(active);
  const teamGroups = getLocalizedTeamGroups(dict.team);

  return <>
    <a className="skip-link" href="#main-content">{dict.nav.skipToContent}</a>
    <SiteHeader locale={active} dict={dict} />
    <ScrollMotion />
    <JsonLd data={teamGraph(active, teamGroups.flatMap((group) => group.members))} />
    <main id="main-content" className="about-page">
      <header className="about-statement">
        <div>
          <TitleMotion as="h1" text={dict.about.pageTitle} variant="write" immediate delayMs={80} cursor />
        </div>
        <div className="about-mission">
          <TitleMotion as="h2" text={dict.about.missionTitle} variant="curtain" immediate delayMs={200} />
          <p>{dict.about.missionBody} {dict.about.locationBody}</p>
        </div>
      </header>

      <section className="team-directory" id="team-directory" aria-labelledby="team-directory-heading">
        <h2 className="visually-hidden" id="team-directory-heading">{dict.about.teamDirectory}</h2>
        <TeamUnitFilter targetId="team-directory" label={dict.team.filterLabel} names={dict.units} />
        {teamGroups.map((group, index) => <section className={`team-group team-group-${group.key}`} key={group.key} aria-labelledby={`group-${index}`}>
          <div className="team-group-head"><div><h3 id={`group-${index}`} {...authoredTitleProps(group.title)}>{group.title}</h3>{group.intro && <p>{group.intro}</p>}</div></div>
          <div className="team-profile-grid">
            {group.members.map((member) => {
              const profile = profileForMember(member.name);
              const name = member.displayName ?? member.name;
              const content = <>
                <div className="team-portrait">{member.portrait
                  ? <img src={member.portrait} alt={fill(dict.about.portraitOf, { name })} />
                  : <TeamSilhouette label={dict.team.noPhoto} />}</div>
                <div className="team-profile-copy">
                  <p className="team-role">{member.role}</p>
                  <h4 {...authoredTitleProps(name)}>{name}</h4>
                  {member.credentials && <p className="team-credentials">{member.credentials}</p>}
                  {member.units.length > 0 && <ul className="team-units" aria-label={dict.units.label}>{member.units.map((unit) => <li key={unit} data-unit={unit}>{dict.units[unit]}</li>)}</ul>}
                </div>
              </>;

              return <article className="team-profile" key={member.name} data-units={member.units.join(" ")}>
                {profile ? <Link className="team-profile-card-link" href={localePath(active, `about/${profile.slug}`)} aria-label={name}>{content}</Link> : content}
              </article>;
            })}
          </div>
        </section>)}
      </section>

      {/* How the team works together reads better once you have met them. */}
      <section className="about-closing"><div><TitleMotion as="h2" text={dict.about.approachTitle} variant="ink" /></div><div><p>{dict.about.approachBody}</p><nav className="about-closing-links" aria-label={dict.about.exploreTopics}><Link className="text-link" href={localePath(active, "topics")}>{dict.about.exploreTopics}</Link><Link className="text-link" href={localePath(active, "research")}>{dict.about.exploreResearch}</Link></nav></div></section>
    </main>
    <SiteFooter locale={active} dict={dict} />
  </>;
}
