import Link from "next/link";
import { notFound } from "next/navigation";
import ObservershipVerify from "../../components/ObservershipVerify";
import { isLocale } from "../../lib/i18n";
import { observershipCopy } from "../../lib/observership-copy";
import { observershipEnabled } from "../../lib/observership-server";
import { PRIVATE_PAGE_METADATA } from "../../lib/seo";
import "../observership/observership.css";

export const metadata = { ...PRIVATE_PAGE_METADATA, referrer: "no-referrer" as const };

export default async function Verify({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || !observershipEnabled()) notFound();
  const t = observershipCopy(locale);
  return <main className="observership observer-shell observer-interior">
    <Link href={`/${locale}/observership`} className="observer-back">{t.back}</Link>
    <p className="observer-kicker">Smart Surgical Team</p>
    <h1>{t.verify}</h1>
    <p>{t.verificationHelp}</p>
    <ObservershipVerify locale={locale} />
  </main>;
}
