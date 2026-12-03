import SiteHeaderClient from "./SiteHeaderClient";
import { headerDict, type Dictionary } from "../lib/dictionaries";
import type { Locale } from "../lib/i18n";

/** Server wrapper: hands the client header only the strings it reads. */
export default function SiteHeader({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  return <SiteHeaderClient locale={locale} dict={headerDict(dict)} />;
}
