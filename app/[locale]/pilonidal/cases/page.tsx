import type { Metadata } from "next";
import { notFound } from "next/navigation";
import UnitCasesPage, { unitCasesMetadata } from "../../../components/UnitCasesPage";
import { isLocale } from "../../../lib/i18n";

// Worker-rendered like every content page (no generateStaticParams): new
// cases must appear without a redeploy. Cached by worker/page-cache.ts.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return unitCasesMetadata(isLocale(locale) ? locale : "en", "pilonidal");
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <UnitCasesPage locale={locale} unit="pilonidal" />;
}
