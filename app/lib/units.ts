/**
 * Smart Surgical Team's units.
 *
 * Head & Neck is the hub: the homepage, /topics and /library are its pages.
 * Breast and Pilonidal Sinus are units of the same team, each with its own ink
 * and its own cases, sharing one staff page and one research page with the hub.
 *
 * A case has no unit column. It belongs to the unit of the topic group it is
 * filed under (`TopicGroup.unit` in ./topics), and a publication to the unit of
 * its top-level research topic (below). Keeping the unit on the taxonomy rather
 * than on every row means an editor never has to set it, and can never set it
 * to disagree with the topics.
 *
 * No server, Supabase or Worker imports: client components and the Node test
 * runner both use this module directly.
 */
import type { PaletteName } from "./research-palettes";

export type UnitId = "head-neck" | "breast" | "pilonidal";

export type UnitConfig = {
  id: UnitId;
  /** Route segment under /{locale}; "" is the hub itself. */
  path: string;
  /** Cover palette for the unit's top-level research topic. */
  researchPalette: PaletteName;
  /** The unit's name in the English-only Admin workspace. Public pages use the dictionaries. */
  adminLabel: string;
};

export const UNITS: Record<UnitId, UnitConfig> = {
  "head-neck": { id: "head-neck", path: "", researchPalette: "teal", adminLabel: "Head & Neck" },
  breast: { id: "breast", path: "breast", researchPalette: "rose", adminLabel: "Breast" },
  pilonidal: { id: "pilonidal", path: "pilonidal", researchPalette: "indigo", adminLabel: "Pilonidal Sinus" },
};

/** Hub first, then the units in the order they appear everywhere on the site. */
export const UNIT_IDS: UnitId[] = ["head-neck", "breast", "pilonidal"];

/**
 * Fired on `window` after the research or team explorer rewrites the #unit
 * fragment (history.replaceState does not fire hashchange), so the header can
 * follow the unit being viewed.
 */
export const UNIT_VIEW_EVENT = "sst-unit-view";

export function isUnitId(value: unknown): value is UnitId {
  return typeof value === "string" && Object.hasOwn(UNITS, value);
}

/**
 * Top-level research topics that belong to a unit other than the hub. Every
 * other top-level topic (thyroid, parathyroid, salivary…) is Head & Neck, so a
 * topic an admin adds later lands in the hub rather than in no unit at all.
 */
const RESEARCH_TOPIC_UNITS: Readonly<Record<string, UnitId>> = { breast: "breast", pilonidal: "pilonidal" };

/** Every topic slug (groups and subtopics, database ones included) per unit. */
export type UnitTopicSlugs = Record<UnitId, ReadonlySet<string>>;

/**
 * The unit a case belongs to, from the slugs of the topics it is filed under.
 *
 * Any topic of a non-hub unit claims the case for that unit, even alongside a
 * hub topic, so a case is never listed by two units. Everything else, including
 * untagged items and posters, stays in the hub, which is where the library
 * listed them before units existed.
 */
export function unitOfTopicSlugs(slugs: readonly string[], unitSlugs: UnitTopicSlugs): UnitId {
  for (const unit of UNIT_IDS) {
    if (unit !== "head-neck" && slugs.some((slug) => unitSlugs[unit].has(slug))) return unit;
  }
  return "head-neck";
}

export function unitForResearchTopicSlug(slug: string | null | undefined): UnitId {
  return (slug && Object.hasOwn(RESEARCH_TOPIC_UNITS, slug) && RESEARCH_TOPIC_UNITS[slug]) || "head-neck";
}

/**
 * Splits a list into one group per unit, hub first, keeping each item's place
 * in the input (pages sort before grouping). Units with nothing in them are
 * left out, so a page never shows an empty unit section.
 */
export function groupByUnit<T>(items: readonly T[], researchTopicSlugOf: (item: T) => string | null | undefined): { unit: UnitId; items: T[] }[] {
  const byUnit = new Map<UnitId, T[]>(UNIT_IDS.map((unit) => [unit, []]));
  for (const item of items) byUnit.get(unitForResearchTopicSlug(researchTopicSlugOf(item)))!.push(item);
  return UNIT_IDS.map((unit) => ({ unit, items: byUnit.get(unit)! })).filter((group) => group.items.length > 0);
}
