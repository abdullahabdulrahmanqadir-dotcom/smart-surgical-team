import Link from "next/link";
import type { Dictionary } from "../lib/dictionaries";
import { fill } from "../lib/dictionaries";
import { localePath, type Locale } from "../lib/i18n";
import { UNITS, type UnitId } from "../lib/units";

export type MastheadSection = "overview" | "cases" | "research" | "team" | "summit";

/**
 * The band under the header on a unit's own pages: the unit's name in its ink
 * and the unit's sections, so a reader always knows which unit they are in and
 * where its research and people are. Rendered inside an element that already
 * carries the unit's data-unit, so --primary is the unit's ink.
 */
export default function UnitMasthead({ locale, unit, dict, current }: { locale: Locale; unit: Exclude<UnitId, "head-neck">; dict: Dictionary; current?: MastheadSection }) {
  const overview = localePath(locale, UNITS[unit].path);
  const sections: [MastheadSection, string, string][] = [
    ["overview", dict.units.overview, overview],
    ["cases", dict.units.cases, localePath(locale, `${UNITS[unit].path}/cases`)],
    ["research", dict.units.research, `${localePath(locale, "research")}#${unit}`],
    ["team", dict.units.team, `${localePath(locale, "about")}#${unit}`],
    ...(unit === "breast" ? [["summit", dict.nav.breastSummit, localePath(locale, "breast-summit")] as [MastheadSection, string, string]] : []),
  ];
  const name = fill(dict.units.unitOf, { unit: dict.units[unit] });

  return <div className="unit-masthead" data-unit={unit}>
    <div className="unit-masthead-inner">
      <Link className="unit-masthead-name" href={overview}>{name}</Link>
      <nav aria-label={name}>
        {sections.map(([key, label, href]) => <Link key={key} href={href} aria-current={current === key ? "page" : undefined}>{label}</Link>)}
      </nav>
    </div>
  </div>;
}
