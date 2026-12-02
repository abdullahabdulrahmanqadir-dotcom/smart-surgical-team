import type { Metadata } from "next";
import { notFound } from "next/navigation";
import UnitPage, { unitPageMetadata } from "../../components/UnitPage";
import { isLocale } from "../../lib/i18n";

// Worker-rendered like every content page (no generateStaticParams): the
// unit's research and cases come from the database and must show new
// publications without a redeploy. Cached by worker/page-cache.ts.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return unitPageMetadata(isLocale(locale) ? locale : "en", "pilonidal");
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <UnitPage locale={locale} unit="pilonidal" />;
}
