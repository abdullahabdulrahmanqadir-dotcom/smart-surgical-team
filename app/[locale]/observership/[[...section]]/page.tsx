import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "../../../components/SiteHeader";
import SiteFooter from "../../../components/SiteFooter";
import ScrollMotion from "../../../components/ScrollMotion";
import { ObservershipConfirmEmail } from "../../../components/ObservershipGuestAccess";
import ObservershipMember from "../../../components/ObservershipMember";
import ObservershipSupervisor from "../../../components/ObservershipSupervisor";
import { IconArrowRight, IconCalendar, IconPin, IconUsers } from "../../../components/icons";
import { getDictionary } from "../../../lib/dictionaries";
import { isLocale } from "../../../lib/i18n";
import { observershipCopy } from "../../../lib/observership-copy";
import { guestApplicationsEnabled, observershipPreviewInbox } from "../../../lib/observership-access";
import { observershipAccessCopy } from "../../../lib/observership-access-copy";
import { acceptingApplications, observershipEnabled } from "../../../lib/observership-server";
import { PRIVATE_PAGE_METADATA } from "../../../lib/seo";
import "../observership.css";

export const metadata = PRIVATE_PAGE_METADATA;

export default async function ObservershipPage({ params }: { params: Promise<{ locale: string; section?: string[] }> }) {
  const { locale, section = [] } = await params;
  if (!isLocale(locale) || !observershipEnabled() || section.length > 1) notFound();
  const view = section[0];
  if (view && !["apply", "my-application", "supervisor", "access"].includes(view)) notFound();
  const dict = getDictionary(locale);
  const t = observershipCopy(locale);
  const base = `/${locale}/observership`;
  const preview = process.env.SST_OBSERVERSHIP_PREVIEW === "1";
  const isOpen = !view || view === "apply" ? await acceptingApplications() : false;
  return <>
    <a className="skip-link" href="#main-content">{dict.nav.skipToContent}</a>
    <SiteHeader locale={locale} dict={dict} />
    <main className="observership" id="main-content">
      {preview && <div className="observer-preview">
        <div className="observer-shell">{locale === "ar" ? "معاينة خاصة · بيانات تجريبية" : "Private preview · Sample data"}</div>
      </div>}
      {!view ? <>
        <ScrollMotion />
        <section className="observer-hero">
          <div className="observer-shell observer-hero-grid">
            <div className="observer-hero-copy">
              <p className="observer-kicker">{dict.brand.name}</p>
              <h1>{t.title}</h1>
              <p className="observer-intro">{t.intro}</p>
              <div className="observer-actions">
                {isOpen && <Link className="btn btn-primary" href={`${base}/apply`}>{t.apply}<IconArrowRight size={18} /></Link>}
                <Link className="btn btn-outline" href={`${base}/my-application`}>{t.status}</Link>
              </div>
            </div>
            <aside className="observer-facts" aria-label={t.overview}>
              <strong className="observer-status"><span />{isOpen ? t.open : t.paused}</strong>
              <p><IconPin size={19} />{t.location}</p>
              <p><IconCalendar size={19} />{t.duration}</p>
              <p><IconUsers size={19} />{t.format}</p>
              {!isOpen && <p className="observer-muted">{t.pausedBody}</p>}
            </aside>
          </div>
        </section>
        <div className="observer-shell observer-overview">
          <div className="observer-columns">
            <section><h2>{t.learn}</h2><p>{t.learnBody}</p></section>
            <section><h2>{t.eligibility}</h2><p>{t.eligibilityBody}</p></section>
          </div>
          <section>
            <h2>{t.process}</h2>
            <ol className="observer-steps">{t.steps.map(([title, detail]) => <li key={title}><h3>{title}</h3><p>{detail}</p></li>)}</ol>
          </section>
        </div>
      </> : <div className="observer-shell observer-interior">
        <Link className="observer-back" href={base}>{t.back}</Link>
        <h1>{view === "apply" ? t.apply : view === "supervisor" ? (locale === "ar" ? "إدارة الطلبات" : "Observership admissions") : view === "access" ? observershipAccessCopy(locale).title : t.status}</h1>
        {view === "supervisor" ? <ObservershipSupervisor locale={locale} /> :
          view === "access" ? <ObservershipConfirmEmail locale={locale} /> :
            <ObservershipMember locale={locale} mode={view === "apply" ? "apply" : "status"} accepting={isOpen} guestApply={guestApplicationsEnabled()} previewInbox={observershipPreviewInbox()} />}
      </div>}
    </main>
    <SiteFooter locale={locale} dict={dict} />
  </>;
}
