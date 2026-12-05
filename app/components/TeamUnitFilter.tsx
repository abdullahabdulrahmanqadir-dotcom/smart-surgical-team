"use client";

import { useEffect, useState } from "react";
import { UNIT_IDS, UNIT_VIEW_EVENT, isUnitId, type UnitId } from "../lib/units";
import type { Dictionary } from "../lib/dictionaries";

type Choice = "all" | UnitId;

/**
 * The unit chips above the team directory.
 *
 * The directory is server-rendered with every member visible, and each card
 * carries `data-units` ("" for people who work across the whole team). This
 * only toggles `hidden` on cards and on groups left empty, so the page is
 * complete without JavaScript and costs the Worker nothing extra. The choice
 * lives in the URL fragment (/about#breast), which keeps the page the cached
 * public document and lets unit pages link straight to their team.
 */
export default function TeamUnitFilter({ targetId, label, names }: { targetId: string; label: string; names: Dictionary["units"] }) {
  const [choice, setChoice] = useState<Choice>("all");

  // Reads the fragment after hydration so server and first client render match.
  useEffect(() => {
    const read = () => {
      const value = window.location.hash.replace(/^#/, "");
      if (isUnitId(value)) setChoice(value);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  useEffect(() => {
    const root = document.getElementById(targetId);
    if (!root) return;
    for (const card of root.querySelectorAll<HTMLElement>("[data-units]")) {
      const units = (card.dataset.units ?? "").split(" ").filter(Boolean);
      card.hidden = choice !== "all" && units.length > 0 && !units.includes(choice);
    }
    for (const group of root.querySelectorAll<HTMLElement>(".team-group")) {
      group.hidden = !group.querySelector("[data-units]:not([hidden])");
    }
  }, [choice, targetId]);

  const choose = (next: Choice) => {
    setChoice(next);
    window.history.replaceState(null, "", next === "all" ? window.location.pathname : `#${next}`);
    window.dispatchEvent(new Event(UNIT_VIEW_EVENT));
  };

  return <div className="unit-chips team-unit-chips" role="group" aria-label={label}>
    <button type="button" className={choice === "all" ? "is-active" : undefined} aria-pressed={choice === "all"} onClick={() => choose("all")}>{names.all}</button>
    {UNIT_IDS.map((unit) => <button key={unit} type="button" data-unit={unit} className={choice === unit ? "is-active" : undefined} aria-pressed={choice === unit} onClick={() => choose(unit)}>{names[unit]}</button>)}
  </div>;
}
