"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import { BrandMark, IconChevronDown, IconClose, IconMenu, IconMoon, IconSun, IconUser } from "./icons";
import LanguageSwitcher from "./LanguageSwitcher";
import { localePath, type Locale } from "../lib/i18n";
import type { HeaderDict } from "../lib/dictionaries";
import { UNIT_IDS, UNITS, UNIT_VIEW_EVENT, isUnitId, type UnitId } from "../lib/units";

type HeaderMember = { name: string; email: string };
type MenuKey = "units" | "events" | "contact" | "more";
type UnitHeaderId = Exclude<UnitId, "head-neck">;
/** A dropdown row: label, hint (may be empty), path, and the unit whose ink it carries. */
type MenuLink = [string, string, string, UnitId?];
type HeaderUser = { id?: string; email?: string; user_metadata?: Record<string, unknown> } | null;

// Mirrors STAFF_ROLES in app/lib/admin-server.ts. The link is a convenience
// only: /admin re-checks the role on the server before showing anything.
const STAFF_ROLES = ["owner", "content_manager", "editor", "contributor"];

// <html data-theme> is written by the inline script in the layout and by the
// switch below, so it is the single source of truth for the active mode.
function getThemeIsDark() {
  return document.documentElement.dataset.theme === "dark";
}

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

// The research and team pages are shared by every unit; their explorers keep
// the chosen unit in the #fragment and announce each change, because
// history.replaceState does not fire hashchange.
function subscribeToUnitView(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener(UNIT_VIEW_EVENT, onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener(UNIT_VIEW_EVENT, onChange);
  };
}

function getUnitFragment() {
  return window.location.hash.replace(/^#/, "");
}

function memberFromUser(user: HeaderUser): HeaderMember | null {
  if (!user?.email) return null;
  return { name: String(user.user_metadata?.full_name ?? user.email), email: user.email };
}

export default function SiteHeaderClient({
  locale,
  dict,
  unit: unitProp,
  observershipLabel,
}: {
  locale: Locale;
  dict: HeaderDict;
  unit?: UnitHeaderId;
  observershipLabel: string | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const unitsButton = useRef<HTMLButtonElement>(null);
  const eventsButton = useRef<HTMLButtonElement>(null);
  const contactButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [member, setMember] = useState<HeaderMember | null>(null);
  const [isStaff, setIsStaff] = useState(false);
  // The switch is positioned by CSS from <html data-theme>; this only mirrors
  // that attribute so the checked state reaches assistive tech. Reading it
  // through useSyncExternalStore keeps the server snapshot (false) and the
  // post-hydration value in step without a state write during render.
  const isDark = useSyncExternalStore(subscribeToTheme, getThemeIsDark, () => false);

  const home = localePath(locale);
  const researchPath = localePath(locale, "research");
  const aboutPath = localePath(locale, "about");

  // A unit's pages carry their unit in the page; the shared research and team
  // pages carry it in the fragment, read after hydration so the server markup
  // (the hub header) and the first client render agree.
  const fragment = useSyncExternalStore(subscribeToUnitView, getUnitFragment, () => "");
  const fragmentUnit = [researchPath, aboutPath].includes(pathname ?? "") && isUnitId(fragment) && fragment !== "head-neck" ? fragment : undefined;
  const unit: UnitHeaderId | undefined = unitProp ?? fragmentUnit;

  const navLinksBefore = [
    [dict.nav.library, "topics"],
    [dict.nav.research, "research"],
    [dict.nav.posters, "posters"],
  ];

  // The units, first in the main menu. Head & Neck is the hub, so its row opens
  // the hub's topic library, the same place its homepage door goes.
  const unitMenuLinks: MenuLink[] = UNIT_IDS.map((id) => [
    dict.units[id],
    id === "head-neck" ? dict.units.hub : "",
    id === "head-neck" ? "topics" : UNITS[id].path,
    id,
  ]);

  const eventsLinks: [string, string, string][] = [
    [dict.nav.allEvents, dict.nav.allEventsHint, "events"],
    [dict.nav.breastSummit, dict.nav.breastSummitHint, "breast-summit"],
  ];

  const navLinksAfter = [
    [dict.nav.news, "news"],
    [dict.nav.about, "about"],
  ];

  // Two doors: patients and visitors (address, hours and the question form all
  // live on /contact), and doctors or institutes (the MDT inquiry).
  const contactLinks: [string, string, string][] = [
    [dict.nav.contactUs, dict.nav.contactUsHint, "contact"],
    [dict.nav.mdt, dict.mdt.kicker, "mdt"],
  ];
  if (observershipLabel) contactLinks.push([observershipLabel, "", "observership"]);

  // A unit's own header: its sections replace the hub's main menu, and the
  // rest of the site (events, news, about, contact) sits under "More".
  const unitHome = unit ? localePath(locale, UNITS[unit].path) : home;
  const unitTitle = unit ? dict.units.unitOf.replace("{unit}", dict.units[unit]) : "";
  const unitSections: [string, string, string][] = unit ? [
    ["cases", dict.nav.library, localePath(locale, `${UNITS[unit].path}/cases`)],
    ["research", dict.units.research, `${researchPath}#${unit}`],
    ["team", dict.units.team, `${aboutPath}#${unit}`],
    ...(unit === "breast" ? [["summit", dict.nav.breastSummit, localePath(locale, "breast-summit")] as [string, string, string]] : []),
  ] : [];
  const moreLinks: MenuLink[] = [
    [dict.nav.allEvents, dict.nav.allEventsHint, "events"],
    [dict.nav.news, "", "news"],
    [dict.nav.posters, "", "posters"],
    [dict.nav.about, "", "about"],
    ...contactLinks,
  ];
  function sectionCurrent(key: string): "page" | "location" | undefined {
    const at = (href: string) => (pathname === href ? "page" : pathname?.startsWith(`${href}/`) ? "location" : undefined);
    if (!unit) return undefined;
    if (key === "cases") return at(localePath(locale, `${UNITS[unit].path}/cases`)) ?? at(localePath(locale, "library"));
    if (key === "research") return at(researchPath);
    if (key === "team") return at(aboutPath);
    return key === "summit" ? at(localePath(locale, "breast-summit")) : undefined;
  }

  // Head & Neck is the hub, so its tab goes to the homepage and is current on
  // the hub's own pages; on shared pages (research, staff, news) no unit is.
  const unitLinks = UNIT_IDS.map((id) => [id, dict.units[id], localePath(locale, UNITS[id].path)] as const);
  function currentUnit(id: UnitId): "page" | "location" | undefined {
    if (unit) return id === unit ? "location" : undefined;
    if (id !== "head-neck") {
      const href = localePath(locale, UNITS[id].path);
      return pathname === href ? "page" : pathname?.startsWith(`${href}/`) ? "location" : undefined;
    }
    if (pathname === home) return "page";
    return [localePath(locale, "topics"), localePath(locale, "library")].includes(pathname ?? "") ? "location" : undefined;
  }

  function menuButtonFor(key: MenuKey | null) {
    return key === "units" ? unitsButton.current : key === "events" ? eventsButton.current : key === "more" ? moreButton.current : contactButton.current;
  }

  function currentPage(path: string) {
    const href = localePath(locale, path);
    if (pathname === href) return "page";
    const library = localePath(locale, "library");
    if (pathname?.startsWith(`${href}/`) ||
      (path === "topics" && (pathname === library || pathname?.startsWith(`${library}/`)))) return "location";
  }

  // A client-side navigation keeps the header mounted, so close the menu here.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOpenMenu(null); }, [pathname]);

  useEffect(() => {
    if (!openMenu) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const button = menuButtonFor(openMenu);
      const menu = button?.parentElement;
      if (menu && !menu.contains(event.target as Node)) setOpenMenu(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [openMenu]);

  useEffect(() => {
    const desktop = window.matchMedia("(width > 900px)");
    const closeOnDesktop = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    try {
      const client = getSupabaseBrowserClient();
      // Row-level security only ever returns the caller's own profile row, so
      // this reveals nothing beyond whether *you* can open the workspace.
      const apply = async (user: HeaderUser) => {
        if (!active) return;
        setMember(memberFromUser(user));
        if (!user?.id) { setIsStaff(false); return; }
        // The browser client is created without generated database types, so
        // this row arrives untyped.
        const { data } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle() as { data: { role?: string } | null };
        if (active) setIsStaff(STAFF_ROLES.includes(String(data?.role ?? "")));
      };
      void client.auth.getUser().then(({ data }) => apply(data.user));
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        void apply(session?.user ?? null);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch {
      // Authentication is optional until Supabase public credentials are configured.
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  function toggleTheme() {
    // The active mode lives on <html data-theme>, set before paint by the inline
    // script in the layout — read it from there so the knob can never disagree
    // with the rendered colours. `isDark` only mirrors it for assistive tech.
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("sst-theme", next);
    } catch {
      /* storage unavailable — the toggle still works for this session */
    }
  }

  const profilePath = localePath(locale, "profile");
  const initials = member?.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const adminPath = localePath(locale, "admin");
  const adminLink = member && isStaff ? (
    <Link className="btn btn-ghost header-admin" href={adminPath}>
      {dict.header.admin}
    </Link>
  ) : null;
  const accountAction = member ? (
    <>
      {adminLink}
      <Link className="header-profile" href={profilePath} aria-label={dict.header.openProfile.replace("{name}", member.name)}>
        <span className="header-profile-avatar" aria-hidden="true">{initials || <IconUser size={16} />}</span>
      </Link>
    </>
  ) : (
    <>
      <Link className="btn btn-ghost header-signin" href={localePath(locale, "sign-in")}>
        {dict.nav.signIn}
      </Link>
      <Link className="btn btn-ghost header-cta header-signup" href={localePath(locale, "sign-up")}>
        {dict.nav.register}
      </Link>
    </>
  );

  const actions = (
    <div className="header-actions">
      <LanguageSwitcher locale={locale} label={dict.nav.languageLabel} />

      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        className="theme-toggle"
        onClick={toggleTheme}
        aria-label={dict.header.switchColourMode}
        title={dict.header.switchColourMode}
      >
        <span className="theme-toggle-track" aria-hidden="true">
          <IconSun className="theme-toggle-glyph theme-toggle-glyph-sun" size={13} />
          <IconMoon className="theme-toggle-glyph theme-toggle-glyph-moon" size={13} />
          <span className="theme-toggle-knob">
            <IconSun className="theme-toggle-knob-icon theme-toggle-knob-sun" size={12} />
            <IconMoon className="theme-toggle-knob-icon theme-toggle-knob-moon" size={12} />
          </span>
        </span>
      </button>

      {accountAction}
    </div>
  );

  function renderDropdown({
    key,
    id,
    label,
    links,
    buttonRef,
    dropdownClassName,
  }: {
    key: MenuKey;
    id: string;
    label: string;
    links: MenuLink[];
    buttonRef: RefObject<HTMLButtonElement | null>;
    dropdownClassName?: string;
  }) {
    const isOpen = openMenu === key;
    const isCurrent = links.some(([, , path]) => currentPage(path)) ? "location" : undefined;
    return (
      <div
        className="primary-nav-more"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setOpenMenu((current) => (current === key ? null : current));
          }
        }}
      >
        <button
          type="button"
          className="primary-nav-trigger"
          ref={buttonRef}
          aria-expanded={isOpen}
          aria-controls={id}
          data-current={isCurrent}
          onClick={() => setOpenMenu((current) => (current === key ? null : key))}
        >
          {label}
          <IconChevronDown size={15} />
        </button>
        <div
          className={`primary-nav-dropdown primary-nav-contact${dropdownClassName ? ` ${dropdownClassName}` : ""}`}
          id={id}
          hidden={!isOpen}
        >
          {links.map(([itemLabel, hint, path, unit]) => (
            <Link key={path} href={localePath(locale, path)} data-unit={unit} aria-current={currentPage(path)} onClick={() => setOpenMenu(null)}>
              <span className="primary-nav-dropdown-label">{itemLabel}</span>
              {hint && <span className="primary-nav-dropdown-hint">{hint}</span>}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <header
      className={`site-header${unit ? " is-unit" : ""}`}
      data-unit={unit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && openMenu) {
          event.preventDefault();
          const button = menuButtonFor(openMenu);
          setOpenMenu(null);
          button?.focus();
          return;
        }
        if (event.key === "Escape" && menuOpen && !event.defaultPrevented) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      {!unit && <div className="header-utility">
        <div className="header-utility-inner">
          <Link className="header-location" href={localePath(locale, "contact")}>{dict.brand.location}</Link>
          {actions}
        </div>
      </div>}
      <div className={`header-inner${unit ? " unit-header-inner" : ""}`}>
        <Link
          className="brand"
          href={home}
          aria-label={`${dict.brand.name}, ${dict.nav.home}`}
        >
          <BrandMark size={48} />
          <span className="brand-name">{dict.brand.name}</span>
        </Link>

        {unit && <>
          <Link className="unit-header-name" href={unitHome} aria-current={pathname === unitHome ? "page" : undefined}>{unitTitle}</Link>
          <nav className="unit-nav" aria-label={unitTitle}>
            {unitSections.map(([key, label, href]) => <Link key={key} href={href} aria-current={sectionCurrent(key)}>{label}</Link>)}
          </nav>
        </>}
        <nav className="primary-nav" aria-label={dict.header.mainNavigation}>
          {unit ? <>
            {renderDropdown({ key: "units", id: "units-menu", label: dict.units.menu, links: unitMenuLinks, buttonRef: unitsButton, dropdownClassName: "primary-nav-units" })}
            {renderDropdown({ key: "more", id: "more-menu", label: dict.nav.more, links: moreLinks, buttonRef: moreButton, dropdownClassName: "primary-nav-more-menu" })}
          </> : <>
            {renderDropdown({
              key: "units",
              id: "units-menu",
              label: dict.units.menu,
              links: unitMenuLinks,
              buttonRef: unitsButton,
              dropdownClassName: "primary-nav-units",
            })}
            {navLinksBefore.map(([label, path]) => (
              <Link key={path} href={localePath(locale, path)} aria-current={currentPage(path)}>{label}</Link>
            ))}
            {renderDropdown({
              key: "events",
              id: "events-menu",
              label: dict.nav.events,
              links: eventsLinks,
              buttonRef: eventsButton,
              dropdownClassName: "primary-nav-events",
            })}
            {navLinksAfter.map(([label, path]) => (
              <Link key={path} href={localePath(locale, path)} aria-current={currentPage(path)}>{label}</Link>
            ))}
            {renderDropdown({
              key: "contact",
              id: "contact-menu",
              label: dict.nav.contactMenu,
              links: contactLinks,
              buttonRef: contactButton,
            })}
          </>}
        </nav>
        {unit && actions}
        <button
          type="button"
          className="icon-button menu-button"
          ref={menuButton}
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? dict.nav.close : dict.nav.menu}
        >
          {menuOpen ? <IconClose /> : <IconMenu />}
        </button>
      </div>
      <nav className="mobile-nav" id="mobile-nav" aria-label={dict.header.mainNavigation} hidden={!menuOpen}>
        {unit && <div className="mobile-nav-units mobile-nav-sections" role="group" aria-label={unitTitle}>
          <Link href={unitHome} aria-current={pathname === unitHome ? "page" : undefined} onClick={() => setMenuOpen(false)}>{dict.units.overview}</Link>
          {unitSections.map(([key, label, href]) => <Link key={key} href={href} aria-current={sectionCurrent(key)} onClick={() => setMenuOpen(false)}>{label}</Link>)}
        </div>}
        <div className="mobile-nav-units" role="group" aria-label={dict.units.label}>
          {unitLinks.map(([id, label, href]) => <Link key={id} href={href} data-unit={id} aria-current={currentUnit(id)} onClick={() => setMenuOpen(false)}>{label}</Link>)}
        </div>
        {[
          ...navLinksBefore,
          ...eventsLinks.map(([label, , path]) => [label, path]),
          ...navLinksAfter,
          ...contactLinks.map(([label, , path]) => [label, path]),
        ].filter(([, path]) => !unit || (path !== "topics" && path !== "research" && !(unit === "breast" && path === "breast-summit"))).map(([label, path]) => (
          <Link key={path} href={localePath(locale, path)} aria-current={currentPage(path)} onClick={() => setMenuOpen(false)}>{label}</Link>
        ))}
        {(!member || isStaff) && (
          <div className="mobile-nav-actions">
            {member
              ? <Link className="btn btn-outline" href={adminPath} onClick={() => setMenuOpen(false)}>{dict.header.admin}</Link>
              : <Link className="btn btn-outline" href={localePath(locale, "sign-up")} onClick={() => setMenuOpen(false)}>{dict.nav.register}</Link>}
          </div>
        )}
      </nav>
    </header>
  );
}
