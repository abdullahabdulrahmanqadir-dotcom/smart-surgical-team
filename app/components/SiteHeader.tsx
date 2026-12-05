import SiteHeaderClient from "./SiteHeaderClient";
import { headerDict, type Dictionary } from "../lib/dictionaries";
import type { Locale } from "../lib/i18n";
import type { UnitId } from "../lib/units";
import { observershipCopy } from "../lib/observership-copy";
import { observershipEnabled } from "../lib/observership-server";

/**
 * Server wrapper: hands the client header only the strings it reads.
 *
 * `unit` turns the header into that unit's own header (one bar, in the unit's
 * ink, with the unit's sections). Pages that belong to a unit pass it; the
 * research and team pages are shared, so the client header also picks the unit
 * up from their #fragment.
 */
export default function SiteHeader({ locale, dict, unit }: { locale: Locale; dict: Dictionary; unit?: Exclude<UnitId, "head-neck"> }) {
  // The Observership link appears only while the program is switched on.
  const observershipLabel = observershipEnabled() ? observershipCopy(locale).title : null;
  return <SiteHeaderClient locale={locale} dict={headerDict(dict)} unit={unit} observershipLabel={observershipLabel} />;
}
