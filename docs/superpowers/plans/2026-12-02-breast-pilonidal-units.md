# Breast & Pilonidal Units: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:executing-plans` (or
> `superpowers:subagent-driven-development`) task by task. Steps use `- [ ]` checkboxes.
> **Stop at every phase gate.** The owner reviews each phase on the live site before the next begins
> (see the project's workflow rule: phase gates and a design interview before every new page).

**Goal:** Add Breast and Pilonidal Sinus as two themed units of Smart Surgical Team, with Head & Neck
as the hub. Each unit gets its own look and its own cases. Staff and research stay single, shared
pages. The site must not become heavier on the Worker's CPU while doing it.

**Architecture:** A *unit* is a property of a topic group, not of a case: a case belongs to the unit
of the topics it is filed under. Units get a CSS-only theme (`data-unit` swaps colour tokens), their
own landing page (`/breast`, `/pilonidal`), and unit-scoped Supabase queries so no page ever loads
another unit's catalogue. Every new public page goes through the existing layered page cache.

**Tech stack:** vinext (Next.js App Router on Cloudflare Workers), Supabase (PostgREST), R2 page and
data cache, service worker, Node test runner.

## Global constraints

- **CPU bar (see §2) is a release gate for every phase.** A phase that fails it is fixed or reverted
  before the next phase starts.
- No query strings for filters or state on public pages. Query strings bypass the page cache, so
  every such visit is a full render. Use `#hash` fragments, read on the client.
- Never bump `PAGE_CACHE_VERSION` in `worker/page-cache.ts`, nor `VERSION` in `public/sw.js` for a
  widened rule: a bump discards every visitor's stored pages and images, and adding a section only
  creates new entries (Breast Summit was added the same way).
- Never add `generateStaticParams()` to a content page (content pages stay Worker-rendered so Admin
  publishes appear without a deploy; AGENTS.md).
- Supabase CLI: run `npx supabase projects list` first, every time. It must list
  `elcjynpdcqxpxfqcamuw` (smartsurgicalteam). **On 2026-12-02 it did not** (the CLI was on the
  kurdosis account). Migrations wait until the owner runs `supabase login` in a real terminal.
- Wrangler: `npx wrangler whoami` must show account `9239fb176e5496e967b95267c9989b53`
  (verified 2026-12-02).
- Branch from `origin/main` (currently `fe16323`, which includes the Breast Summit page). The local
  `fix/mdt-sent-card` checkout is behind it. (Its uncommitted neck-plate work was deleted at the
  owner's request on 2026-12-02; the homepage keeps the thyroid plate.)
- Copy: no em dashes in site copy (commit `8a027f6`). No invented numbers, outcomes or testimonials
  (PRODUCT.md). Arabic is first-class: every new string has an `ar` value, checked at `/ar` in RTL.
- Tokens only: no literal hex, `font-size`, `letter-spacing` or `box-shadow` outside the token set
  (DESIGN.md). Both light and dark themes for every new colour.
- Public names: "Head & Neck", "Breast", "Pilonidal Sinus". "PNS" is internal shorthand only (to a
  head and neck reader it means paranasal sinus). "Pilonidal cyst" is a search synonym in metadata,
  not a label.

## Phase map (merged 2026-12-02)

The owner asked for fewer, larger phases. Three phases, each ending in a stop for review:

| Phase | Contains (original tasks) | Visible change | Waits on |
|---|---|---|---|
| **1. Foundation** | 0.2, 1.1 to 1.6 | None; existing pages get lighter | Nothing (in progress) |
| **2. Shared pages** | 2.1 to 2.4 research sections and pilonidal re-filing, 3.1 to 3.3 staff filters | Research sections, staff chips | D1 paper list approval, D2 staff by unit |
| **3. Units live** | 4.x Breast, 5.x Pilonidal, 6.x hub wiring and launch | /breast, /pilonidal, unit tabs, homepage band | D3 cases ready, D5 plates, one design interview covering both units and the hub wiring |

D8 (cache fix) is **not approved** and is not part of any phase until the owner says yes.

**Owner decisions, 2026-12-02 (later):** D1 approved (move all 10 pilonidal papers, migration 0032).
Research gets a unit switch on top (chips with counts). Staff gets chips + small unit tags (still
needs D2, the staff list). Launch bar: **launch by 2026-12-03 with simple unit pages**, no minimum
case count. So the first launch is: unit pages built from what is already real (each unit's
published research, its subject index with counts, its cases if any, a link to the team), the
research unit switch, unit tabs in the header utility bar (location link dropped from it; still in
the Contact menu), and footer links. Unit images (D5) and staff chips follow after launch.

Phase 1 adjustments found while starting it:
- Migration number is **0031**: `0030_collaborators.sql` is already on main and is **not applied** to the
  database (`public.collaborators` does not exist). That is outside this plan; flagged to the owner.
- Phase 1 adds only the **case** topics for the new units (hidden from the public site, visible to
  editors). The Pilonidal **research** topic moves to Phase 2: a research topic shows in the public
  research filters the moment it exists, so it should arrive with its papers.
- The team's 10 pilonidal papers today: 5 under `facial-reconstructive / pilonidal-head-neck`, 5 under
  `breast / breast-region-axilla`. None is sacrococcygeal.

---

## 1. Decisions

### Locked (owner, 2026-12-02)

| Decision | Value |
|---|---|
| Hub | Head & Neck. The current homepage, `/topics` and `/library` remain the Head & Neck hub. |
| Units | Breast, Pilonidal Sinus. |
| Staff | One page for everyone, filterable by unit. |
| Research | One page, clearly sectioned by unit. |
| Distinct per unit | Cases and theme. |
| CPU | Baseline first, a bar every phase must meet. |

### Open, with the recommendation to confirm

| # | Question | Recommendation | Needed by |
|---|---|---|---|
| D1 | Where do pilonidal papers and cases filed under Head & Neck or Breast go? | File by disease: into Pilonidal; body-site units link across. Owner approves the paper list (Task 2.3) before anything moves. | Phase 2 |
| D2 | Which staff belong to which units? | Owner supplies the list; one person may hold several units. | Phase 3 |
| D3 | Minimum real cases before a unit goes public | 6 published cases per unit. | Phases 4 and 5 |
| D4 | Unit colours | Breast: berry ink `#8a2d5c` (dark `#e08cb4`). Pilonidal: slate-indigo ink `#3b5578` (dark `#8fb0d8`). Both pass AA on ivory and on the dark ground, and stay clear of the error rose, the caution honey and the conversion copper (§4). Settled in the Phase 4 design interview. | Phase 1 (tokens can ship behind hidden units) |
| D5 | Unit images | **Reopened 2026-12-02:** the owner rejected the Schultze 1905 neck plate on sight ("looks horrible") and it was removed; the homepage keeps the thyroid plate (`ThyroidPlate.tsx`, `thyroid-atlas-*.webp`). Each unit's image is chosen by the owner from shown options, judged against the thyroid plate, before anything is built. Licence verified before use. | Phase 3 |
| D6 | How the header carries units | Unit tabs in the existing utility bar (`Head & Neck · Breast · Pilonidal Sinus`), current unit marked. Adds nothing to the 7-item primary nav. | Phase 6 |
| D8 | Make cached visits actually cheap (Finding 1). **A caching change: needs the owner's explicit yes (AGENTS.md).** | Key the page cache by a *content version* that every Admin publish bumps, and raise the fresh window from 60 s to 15 min. Publishing becomes instant (today: up to a minute), and a page re-renders only after a publish or every 15 min instead of on almost every visit. Cost: one extra small R2 read per request. Edits made directly in the database, not through Admin, would take up to 15 min to show. Rollback: revert one PR. | Before Phase 1 (optional but recommended) |
| D7 | PRODUCT.md still says "Head and neck only. Breast content is explicitly out of scope." | Rewrite Positioning to the hub-and-units model; keep the hub tagline. | Phase 0 |

---

## 2. CPU baseline and the bar

### Why this matters

The Worker runs on the Cloudflare Free plan (10 ms CPU per request). Over the last 30 days
(2026-11-02 → 2026-12-02, Cloudflare GraphQL `workersInvocationsAdaptive`, script `smart`):

| Outcome | Requests | Share | CPU p50 / p90 / p99 |
|---|---|---|---|
| success | 106,210 | 98.4% | 11.9 / 124.8 / 243.7 ms |
| **exceededResources (Error 1102)** | **400** | **0.37%** | killed at ~10 ms |
| clientDisconnected | 1,270 | 1.2% | 36.5 / 128.4 / 178.4 ms |
| loadShed + stream disconnect | 20 | <0.1% | n/a |

Requests over 10 ms mostly succeed on burst allowance, but about **13 a day die with 1102**. Today a
full render already costs far more than 10 ms, so "never above 10 ms" is not reachable by any page
that renders. What *is* controllable: how often a page renders (cache hits), how heavy each render
is, and that new pages are no heavier than the ones we have.

### Per-route baseline (2026-12-02, production, `scripts/cpu-probe.mjs`)

CPU per request from `wrangler tail`. "Cached" is a plain `Accept: text/html` visit; "Render" forces
a full render with a unique query string; "In-app nav" is an RSC request (a click inside the site).

| Route | Cached visit | Render 1 | Render 2 | In-app nav |
|---|---|---|---|---|
| `/en` | 69 ms (STALE) | 54 | 51 | 45 |
| `/ar` | 44 ms (STALE) | 87 | 86 | 60 |
| `/en/topics` | 66 ms (STALE) | 28 | 48 | 48 |
| `/en/topics/thyroid-parathyroid` | 63 ms (STALE) | 54 | 45 | 74 |
| `/en/library` | 127 ms (STALE) | 99 | 119 | 135 |
| `/en/library/{case}` | 68 ms (STALE) | 97 | 37 | 39 |
| `/en/research` | 91 ms (STALE) | 92 | 76 | 78 |
| `/en/research/{id}` | 48 ms (STALE) | 49 | 44 | 53 |
| `/en/about` | 41 ms (STALE) | 29 | 29 | 50 |
| `/en/about/{profile}` | 113 ms (STALE) | 1102 | 1102 | 91 |
| `/en/news`, `/events`, `/posters`, `/mdt` | invalid: the probe had exhausted the burst allowance (see below) | | | |
| `/en/terms` | 10 ms (STALE) | 36 | 34 | 22 |

**Finding 1: the page cache saves latency, not CPU.** Every "cached" visit came back `STALE`, and
a STALE serve starts a full re-render in the same invocation (`refreshInBackground` in
`worker/page-cache.ts`), so it costs as much CPU as an uncached render. Pages are fresh for only 60 s
and the site gets about 2 requests a minute across all pages, so almost every visit is STALE. In
practice **nearly every page view is a full render**. This, not the units, is the largest CPU lever
on the site. See decision D8.

**Finding 2: `/en/library` is the heaviest page (99–135 ms).** It renders every card server-side.
The catalogue it reads is 89 items / 243 KB of JSON, most of it `content_media` rows pulled only to
pick a thumbnail. Parsing that is a few ms; rendering 89 cards is the bulk. Unit scoping (Task 1.3)
is therefore for correctness, not CPU. The CPU levers are D8, a fixed first page of cards on
`/library`, and a slimmer card select (follow-ups, each needing the owner's yes).

**Finding 3: the probe itself is a load.** At 4 s spacing it exhausted the Worker's burst allowance
after about 40 renders; 12 of its own requests got Error 1102 (11:00 UTC). Tail and GraphQL show no
real visitor got one. Future probes: 15 s spacing, at most 20 renders a run, off-peak.

Baseline raw data: `docs/project/cpu-baseline-2026-12-02.md` (Task 0.2).

### The bar (checked after every phase that deploys)

1. **Site-wide 1102 rate does not rise.** The 7-day `exceededResources` share after the phase is
   ≤ the 7-day share before it. If it rises by more than 0.1 percentage points, the phase is
   reverted while it is investigated.
2. **Existing routes do not get heavier.** Each route's median render CPU (3 renders) is ≤ 120% of
   its baseline median. Single renders vary a lot between isolates (the case page measured 97 and
   37 ms), so only medians are compared.
3. **New routes are no heavier than their nearest existing equivalent:** `/breast`, `/pilonidal` ≤
   the `/en/topics/thyroid-parathyroid` baseline; themed case pages ≤ the case-page baseline.
4. **Every new public route is cached:** `x-sst-page-cache` goes `MISS` → `HIT` on the second
   `Accept: text/html` request, in both locales.
5. **Phase 1 must not make things heavier** (bar 2 applies to every existing route).

---

## 3. Information architecture

### Page hierarchy

```
Head & Neck hub (/en, /ar)                       ← unchanged homepage, gains a units band (Phase 6)
├── Topics: Head & Neck (/topics)                ← head & neck map; H&N groups only
│   └── Topic group (/topics/{group})            ← themed by the group's unit
├── Library (/library)                           ← H&N cases only
│   └── Case (/library/{slug})                   ← URL unchanged for every unit; themed by unit
├── Breast unit (/breast)                        ← NEW: landing, groups, latest cases, links out
│   └── Breast topic groups (/topics/{group})    ← same template, Breast theme
├── Pilonidal Sinus unit (/pilonidal)            ← NEW: same structure
│   └── Pilonidal topic groups (/topics/{group})
├── Research (/research)                         ← one page, sections #head-neck #breast #pilonidal
│   └── Paper (/research/{id})                   ← themed by its topic's unit
├── About / Staff (/about)                       ← one page, unit chips via #breast etc.
│   └── Profile (/about/{slug})                  ← unit badges
├── Breast Summit (/breast-summit)               ← existing; linked from /breast
├── Posters, Events, News                        ← shared, unchanged
└── Contact, MDT                                 ← shared, unchanged
```

Every page is at most 3 clicks from the hub. No existing URL changes, so no new redirects.

### URL map

| Page | URL | Parent (breadcrumb) | Nav location | Cached |
|---|---|---|---|---|
| Breast unit | `/{locale}/breast` | Home | Utility-bar unit tab, mobile menu, footer | Yes (new rule) |
| Pilonidal unit | `/{locale}/pilonidal` | Home | Same | Yes (new rule) |
| Unit topic group | `/{locale}/topics/{group}` | Unit landing | Unit landing | Yes (existing rule) |
| Unit case | `/{locale}/library/{slug}` | Unit › group | Unit landing, group page | Yes (existing rule) |
| Research section | `/{locale}/research#breast` | Research | Unit landing link | Yes (fragment is client-side) |
| Staff filter | `/{locale}/about#pilonidal` | About | Unit landing link | Yes (fragment is client-side) |

### Navigation spec

- **Primary nav** stays at its 6 links + Contact menu (already at the 7-item ceiling).
- **Unit tabs** live in the utility bar (left side, where the location link sits on wide screens; the
  location moves into the Contact menu, which already holds address and hours). Three tabs, current
  unit marked with its ink underline and `aria-current="true"`. On the hub, Head & Neck is current.
- **Mobile menu:** unit tabs become the first group in the menu, above the page links.
- **Footer:** a "Units" column with the three units.
- **Breadcrumbs** on case and group pages start at the unit: `Breast / Granulomatous mastitis / {case}`,
  with `BreadcrumbList` structured data.
- **Brand lockup** stays Smart Surgical Team on every page. The unit shows in the tabs and the page,
  never in the logo, so every unit reads as the same team.

### Internal linking

- Each unit landing links to: its topic groups, its latest cases, its research section, its staff
  filter, and (Breast) the Breast Summit.
- Each case page's "related" block draws from **its own unit only** (today it can mix in any case of
  the same kind).
- Research and staff sections link back to their unit landing.
- The hub links to both units once (Phase 6 band), not on every section.

---

## 4. Design: one team, three personalities

**Visual authority:** DESIGN.md, "The Surgical Journal". Units are *sections of the same journal*,
not new sites. This is an extension of an established world: the type, layout, radii, rules, motion
and components are fixed. Only these change per unit:

| Layer | Shared | Per unit |
|---|---|---|
| Typography, grid, radii, hairlines, motion | ✓ | |
| Header, footer, brand lockup | ✓ | Current unit tab marked |
| Interactive ink (`--primary` family) | | ✓ teal / berry / slate-indigo |
| Soft wash (`--primary-soft`) | | ✓ derived from the ink |
| Signature image | Treatment matched to the homepage thyroid plate | ✓ chosen per unit by the owner (D5) |
| Research cover palette | | ✓ teal family / rose / new indigo |
| Copper (conversion), olive / rose / honey (signals) | ✓ unchanged everywhere | |

**Precedent in the codebase:** the Breast Summit page already re-themes by redefining `--primary`,
`--bg` and friends on its own route (`breast-summit.css`). Units use the same mechanism, but scoped
by a `data-unit` attribute and limited to the ink family.

**Colour candidates (D4), measured:**

| Ink | Light | vs ivory | ΔE from error rose | Dark | vs dark ground |
|---|---|---|---|---|---|
| Head & Neck (existing) | `#146c6a` | 5.90 | 57.6 | `#4aa9a5` | 6.47 |
| Breast | `#8a2d5c` | 7.65 | 24.7 | `#e08cb4` | 7.40 |
| Pilonidal Sinus | `#3b5578` | 7.24 | 45.0 | `#8fb0d8` | 8.08 |

Breast is deliberately a deeper, more violet berry than the Summit's crimson `#c43c63`: related, but
the Summit stays an event brand of its own.

**Anti-slop rules for every unit surface** (checked in each phase's finish review):

- No gradient blobs, glows, glassmorphism, icon-tile grids or "why choose us" blocks.
- No stock imagery and no generated imagery of patients or anatomy. A unit image is one the owner
  picked from shown options (D5), with its source credited; cases use the team's own consented
  photographs.
- No invented numbers ("500+ breast operations") unless the owner supplies the source.
- One signature moment per unit landing (the plate). Everything else is the journal's quiet grammar.
- The difference between units must survive a greyscale check: if the pages only differ by hue, the
  plate and the content are not doing their job.
- Empty, short, long and Arabic versions of every editor-filled field are designed, not discovered.

**Process per unit page** (Phases 4 and 5): design interview → `impeccable shape` brief →
`concept-seed --scope surface --mode read` → comps → owner approval → build → detector → finish
reviewer → DESIGN.md extended with the unit section.

---

## 5. Data model

| Thing | Where it lives | Change |
|---|---|---|
| Unit list and per-unit config | Code: `app/lib/units.ts` (new) | New |
| Topic group → unit | Code: `TopicGroup.unit` in `app/lib/topics.ts` | New field, default `head-neck` |
| Breast / Pilonidal topic groups and subtopics | Code (`topics.ts`) + rows in `public.topics` (migration 0030) | New, `visible: false` until launch |
| Research top topic → unit | Code map in `units.ts` (`breast` → breast, `pilonidal` → pilonidal, else head-neck) | No DDL |
| Pilonidal research topic + subtopics | `public.research_topics` (migration 0030), palette `indigo` | New rows |
| Staff unit membership | Code: `TeamMember.units` in `app/lib/team.ts` | New field |
| A case's unit | Derived from its topics | No column |

Migrations only add rows. The paper re-filing in Task 2.3 is an `UPDATE` with a committed rollback
file holding every row's previous values.

---

## Phase 1: Foundation (original Phases 0 and 1)

### Prepare

### Task 0.1: Owner actions (blocking)

- [ ] Owner runs `supabase login` in a real terminal on the smartsurgicalteam account; then
      `npx supabase projects list` shows `elcjynpdcqxpxfqcamuw`.
- [ ] Owner answers D2 (staff by unit) and D3 (minimum cases), and says where the breast and
      pilonidal case material lives. Do not open patient folders without being pointed at them.
- [ ] Owner approves the PRODUCT.md Positioning rewrite (D7).

### Task 0.2: Worktree and repeatable CPU probe

**Files:** Create `scripts/cpu-probe.mjs`, `docs/project/cpu-baseline-2026-12-02.md`

- [ ] Create a worktree from `origin/main`: `git worktree add ../website-units -b feature/units origin/main`.
- [ ] Commit the probe used for §2 as `scripts/cpu-probe.mjs`: it reads a route list, sends for
      each route one `Accept: text/html` request (records `x-sst-page-cache`), three requests with a
      unique `?cpuprobe=` (forces a render; the median is the figure), and one `rsc: 1` request,
      **15 s apart, at most 20 renders per run, off-peak**, each tagged with an `x-probe` header;
      while `npx wrangler tail smart --format json` records `cpuTime` per request; then joins on
      `x-probe`, drops any request whose outcome is not `ok` from the medians, and prints a table.
- [ ] Re-measure `/en/news`, `/en/events`, `/en/posters`, `/en/mdt` and `/en/about/{profile}`
      with the safer settings (their 2026-12-02 figures are invalid).
- [ ] Commit the 2026-12-02 baseline output as `docs/project/cpu-baseline-2026-12-02.md`.

---

### Build (no visible change; makes existing pages lighter)

### Task 1.1: The unit model

**Files:** Create `app/lib/units.ts`; Test `tests/units.test.mjs`; Modify `package.json` (test list)

**Produces:** `type UnitId = "head-neck" | "breast" | "pilonidal"`, `UNITS: Record<UnitId, UnitConfig>`,
`unitForResearchTopicSlug(slug: string | null | undefined): UnitId`, `isUnitId(value: unknown): value is UnitId`.

- [ ] Write the failing test:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { UNITS, isUnitId, unitForResearchTopicSlug } from "../app/lib/units.ts";

test("there are exactly three units and head & neck is the hub", () => {
  assert.deepEqual(Object.keys(UNITS), ["head-neck", "breast", "pilonidal"]);
  assert.equal(UNITS["head-neck"].path, "");
  assert.equal(UNITS.breast.path, "breast");
  assert.equal(UNITS.pilonidal.path, "pilonidal");
});

test("research topics map to units, unknown topics fall back to the hub", () => {
  assert.equal(unitForResearchTopicSlug("breast"), "breast");
  assert.equal(unitForResearchTopicSlug("pilonidal"), "pilonidal");
  assert.equal(unitForResearchTopicSlug("thyroid"), "head-neck");
  assert.equal(unitForResearchTopicSlug(null), "head-neck");
});

test("isUnitId rejects anything else", () => {
  assert.ok(isUnitId("breast"));
  assert.ok(!isUnitId("pns"));
  assert.ok(!isUnitId(undefined));
});
```

- [ ] Run `node --import ./tests/register-hooks.mjs --test tests/units.test.mjs`. Expected: FAIL, module not found.
- [ ] Implement:

```ts
// app/lib/units.ts
/**
 * Smart Surgical Team's units. Head & Neck is the hub; Breast and Pilonidal
 * Sinus are units of the same team with their own ink and cases. A case has
 * no unit column: it belongs to the unit of the topic group it is filed under.
 */
import type { PaletteName } from "./research-palettes";

export type UnitId = "head-neck" | "breast" | "pilonidal";

export type UnitConfig = {
  id: UnitId;
  /** Route segment under /{locale}; "" is the hub itself. */
  path: string;
  /** Research cover palette for this unit's top-level research topic. */
  researchPalette: PaletteName;
};

export const UNITS: Record<UnitId, UnitConfig> = {
  "head-neck": { id: "head-neck", path: "", researchPalette: "teal" },
  breast: { id: "breast", path: "breast", researchPalette: "rose" },
  pilonidal: { id: "pilonidal", path: "pilonidal", researchPalette: "indigo" },
};

export const UNIT_IDS = Object.keys(UNITS) as UnitId[];

export function isUnitId(value: unknown): value is UnitId {
  return typeof value === "string" && value in UNITS;
}

const RESEARCH_TOPIC_UNITS: Record<string, UnitId> = { breast: "breast", pilonidal: "pilonidal" };

export function unitForResearchTopicSlug(slug: string | null | undefined): UnitId {
  return (slug && RESEARCH_TOPIC_UNITS[slug]) || "head-neck";
}
```

- [ ] Add `indigo: { base: "#141c2e", glow: "#3b5578", edge: "#dfe6f2" }` and its label `"Indigo"`
      to `app/lib/research-palettes.ts`. Check white title text on `glow` ≥ 4.5:1 with the same
      contrast check used in §4.
- [ ] Add `tests/units.test.mjs` to the `test` script in `package.json`.
- [ ] Run the test. Expected: PASS. Commit `Add the unit model for Breast and Pilonidal Sinus`.

### Task 1.2: Topic groups carry a unit; new groups exist but stay hidden

**Files:** Modify `app/lib/topics.ts`, `app/lib/topic-tree.ts`; Test `tests/units.test.mjs`

**Consumes:** `UnitId` from 1.1. **Produces:** `TopicGroup.unit: UnitId`,
`topicGroupsForUnit(unit: UnitId): TopicGroup[]` (public groups only),
`unitForTopicSlug(slug: string): UnitId` (group or subtopic slug).

- [ ] Write the failing test (append to `tests/units.test.mjs`):

```js
import { TOPIC_GROUPS, topicGroupsForUnit, unitForTopicSlug } from "../app/lib/topics.ts";

test("every topic group names a real unit, and the four existing groups are head & neck", () => {
  for (const group of TOPIC_GROUPS) assert.ok(isUnitId(group.unit), `${group.slug} has no unit`);
  for (const slug of ["thyroid-parathyroid", "salivary-glands", "neck-lymphatic", "skin-soft-tissue"]) {
    assert.equal(unitForTopicSlug(slug), "head-neck");
  }
});

test("hidden unit groups exist but are not public yet", () => {
  assert.ok(TOPIC_GROUPS.some((group) => group.unit === "breast"));
  assert.ok(TOPIC_GROUPS.some((group) => group.unit === "pilonidal"));
  assert.deepEqual(topicGroupsForUnit("breast"), []);
  assert.deepEqual(topicGroupsForUnit("pilonidal"), []);
});

test("a subtopic resolves to its group's unit", () => {
  const breast = TOPIC_GROUPS.find((group) => group.unit === "breast");
  assert.equal(unitForTopicSlug(breast.subTopics[0].slug), "breast");
  assert.equal(unitForTopicSlug("papillary-carcinoma"), "head-neck");
});
```

  (When Phase 6 unhides the units, the second test flips to asserting they are public.)
- [ ] Add `unit: UnitId` to `TopicGroup` (existing four groups get `"head-neck"`), and add the Breast
      and Pilonidal groups with `visible: false`. Group and subtopic names come from the owner's case
      material in Task 0.1; the Breast list starts from the research taxonomy in migration 0025.
- [ ] Run tests, commit.

### Task 1.3: Unit-scoped case listings (done 2026-12-02, approach changed)

**Files:** Modify `app/lib/content.ts`, `app/[locale]/library/page.tsx`,
`app/[locale]/library/[id]/page.tsx`, `app/[locale]/topics/[slug]/page.tsx`

**Consumes:** `topicGroupsForUnit`, `unitForTopicSlug`. **Produces:**
`getUnitContent(unit: UnitId): Promise<ContentCard[]>`.

**As built:** `getUnitContent(unit)` filters the existing cached catalogue with
`unitOfTopicSlugs(card topic slugs, getUnitTopicSlugs())`. A Supabase inner-join filter was rejected:
the live catalogue has 7 untagged items and 7 posters that `/library` lists today, and an inner join
would silently drop them. Verified against the live data: all 89 published items resolve to the hub,
so Phase 1 changes no listing. Hidden unit groups count, so a Breast case published before launch
is already kept out of the hub library.

- [x] ~~Add a per-unit fetch that filters in Supabase with an aliased inner embed,~~ so the full
      `content_topics` embed is still returned for display:

```ts
async function fetchUnitCards(unit: UnitId): Promise<ContentCard[]> {
  if (!canUseContentDatabase()) return [];
  const slugs = unitTopicSlugs(unit); // group + subtopic slugs from topicGroupsForUnit
  if (!slugs.length) return [];
  const { data, error } = await getSupabaseServerClient()
    .from("content_items")
    .select(`${CARD_SELECT},unit_filter:content_topics!inner(topics!inner(slug))`)
    .eq("status", "published")
    .eq("access_level", "public")
    .in("unit_filter.topics.slug", slugs)
    .order("published_at", { ascending: false });
  if (error) throw new Error(`unit content cards query failed (${unit}): ${error.message}`);
  if (!data) throw new Error(`unit content cards query returned no payload (${unit})`);
  return (data as unknown as CardRow[]).map((row) => mapBase(row, thumbnailUrlFor(row, row.content_media)));
}
const cachedUnitCards = unstable_cache(fetchUnitCards, ["published-unit-cards"], { revalidate: REVALIDATE_SECONDS, tags: [CONTENT_CACHE_TAG] });
```

  wrapped in a `safeUnitCards(unit)` with the same throw-not-cache and `noteDegradedRead()`
  behaviour as `safeCards`.
- [ ] `/library` uses `getUnitContent("head-neck")`. `/topics/{group}` uses the group's unit.
      The case page's `RelatedContent` uses the case's unit, so related items never cross units.
- [ ] Verify locally with `npm run dev` (see memory: fresh `wrangler login` may be needed) that
      `/en/library` lists the same cases as before, and that the query returns the same count as
      the old in-Worker filter for each H&N group.
- [ ] Run `npm test`. Commit `Scope case queries to a unit instead of loading the catalogue`.

### Task 1.4: Unit theme tokens

**Files:** Modify `app/globals.css`; Create `tests/unit-tokens.test.mjs`

- [ ] Test: parses `globals.css`, finds `[data-unit="breast"]` and `[data-unit="pilonidal"]` blocks
      for light and `[data-theme="dark"]` combinations, and asserts each `--primary` has ≥ 4.5:1
      contrast on its ground (`--bg`, `--surface`).
- [ ] Add the blocks. Each redefines only `--primary`, `--primary-strong`, `--primary-soft`,
      `--primary-ring` and a new `--unit-ink`. Signal colours and copper are not touched.
- [ ] Run tests, commit.

### Task 1.5: Cache rules for the new routes

**Files:** Modify `worker/page-cache.ts`, `public/sw.js`, `tests/service-worker.test.mjs`

- [ ] Add `breast` and `pilonidal` to the section list in the test (it must fail first).
- [x] Add `breast|pilonidal` to `PUBLIC_DOCUMENT` in **both** files, identical literals. No version
      bump in either file. The test matches real paths, because a substring check passes for
      `breast` already (it is inside `breast-summit`).
- [ ] Run tests, commit.

### Task 1.6: Migration 0031 and admin topic picker grouped by unit

**Files:** Create `supabase/migrations/0031_unit_case_topics.sql`; Modify the admin topic picker
(`app/components/AdminWorkspace.tsx`)

- [ ] Migration: insert the Breast and Pilonidal case topics (`public.topics`), all
      `on conflict (slug) do nothing`, written in the style of 0025. (The Pilonidal research topic
      is Phase 2.)
- [x] Admin: the major-topic menu groups topics under unit headings and marks hidden ones "(not
      public yet)". No two-unit warning is needed: the picker already allows exactly one major topic.
- [ ] **Apply only after this code is deployed** (on the old code, a case filed under the new topics
      would be listed in the Head & Neck library) and after the `projects list` check, with
      `npx supabase db query --linked -f supabase/migrations/0031_unit_case_topics.sql` (never `db push`).

### Phase 1 gate

- [ ] `npm test` and `npm run lint` pass; `npx wrangler deploy --dry-run` reports bundle size.
- [ ] Deploy (push to `main` only with the owner's yes). No visible change on `/en` and `/ar`.
- [ ] Rerun the CPU probe: bar items 2 and 5. Record results in the baseline doc.
- [ ] After 7 days: bar item 1. **Stop and report.**

---

## Phase 2: Shared pages (original Phases 2 and 3)

### Research, sectioned by unit

- [ ] **Design interview** (short): section order, the in-page section index, how a unit section is
      introduced, and the mobile behaviour.
- [ ] **Task 2.1** `groupPublicationsByUnit(publications, topics)` pure function + test (empty
      units are omitted, order is hub first).
- [ ] **Task 2.2** `ResearchExplorer`: one section per unit with `id="head-neck|breast|pilonidal"`,
      a sticky section index, the existing filters working inside each section, the unit's ink on its
      section header. Hash in, hash out; no query strings.
- [ ] **Task 2.3** Pilonidal research topic (migration, palette `indigo`) and re-filing: generate the list of papers whose subtopic or title is
      pilonidal (title, current topic, proposed topic) for the owner's approval (D1). Then one
      `UPDATE` script plus a rollback script holding every previous `topic_id`/`subtopic_id`.
- [ ] **Task 2.4** Paper detail pages take their unit's theme.
### Staff, one page with unit filters

- [ ] **Design interview:** chip placement, behaviour with JavaScript off (everyone shown),
      multi-unit members.
- [ ] **Task 3.1** `TeamMember.units: UnitId[]` from D2, with a test that every visible member has
      at least one unit.
- [ ] **Task 3.2** Chips (`All · Head & Neck · Breast · Pilonidal Sinus`) in a small client
      component; state in the hash (`/about#breast`); no extra server work.
- [ ] **Task 3.3** Unit badges on profile pages.
- [ ] **Phase 2 gate:** CPU bar 2 on `/en/research`, a paper page and `/en/about`; keyboard and
      screen-reader check of the chips; `/ar` in RTL; detector + finish review. **Stop and report.**

## Phase 3: Units live (original Phases 4, 5 and 6)

### Breast unit (`/breast`)

- [ ] **Content gate (D3):** at least the agreed number of real, consented Breast cases published
      (still hidden) and filed under Breast topics.
- [ ] **Design interview → shape brief → concept-seed → comps → owner approval** (process in §4).
- [ ] **Task 4.1** Image: show the owner 3 candidate breast images, side by side with the homepage
      thyroid plate at the same size, in light and dark mode; build only the chosen one. Record source
      and licence; produce WebP at the thyroid plate's two widths (640, 1024).
- [ ] **Task 4.2** `app/[locale]/breast/page.tsx` + `breast.css`: plate, the unit's topic groups,
      latest cases (fixed first page from `getUnitContent("breast")`, rest loaded on demand), links
      to `/research#breast`, `/about#breast` and the Breast Summit. `data-unit="breast"` on `<main>`.
- [ ] **Task 4.3** Breast topic groups and cases take the theme and the unit breadcrumb.
- [ ] **Task 4.4** SEO: metadata in both locales, hreflang, sitemap entry, `BreadcrumbList`
      structured data. (Phase 5 adds "pilonidal cyst" as a synonym in the Pilonidal metadata.)
- [ ] **Task 4.5** Arabic copy, RTL, dark mode, empty and short states.
- [ ] CPU bars 3 and 4 on `/en/breast` and `/ar/breast`.

### Pilonidal Sinus unit (`/pilonidal`)

Same tasks as the Breast unit, with the Pilonidal plate (sacrococcygeal region) and copy. The design
interview covers it separately: the unit must not become a recolour of Breast.

### Hub wiring and launch

- [ ] **Design interview:** the homepage units band, utility-bar tabs (D6), footer column.
- [ ] **Task 6.1** Utility-bar unit tabs + mobile menu group; the location link moves to the
      Contact menu.
- [ ] **Task 6.2** Homepage units band (one band, two doors, each with its plate and one line).
- [ ] **Task 6.3** Footer "Units" column; About and research cross-links.
- [ ] **Task 6.4** Unhide the units (`visible: true`).
- [ ] **Phase 3 gate:** full CPU probe across every route (bars 2 to 4); detector + finish
      reviewer verdict table to the owner; DESIGN.md gains the units section; both locales, both
      themes, phone and desktop screenshots to the owner; 7 days later, bar 1.

---

## Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| A unit page renders too heavily | Unit-scoped queries, fixed first page of cards, CPU gate per phase | Revert the phase PR; units are hidden until Phase 6 |
| Wrong database migrated | `projects list` check every time; `db query --linked -f` only | Migrations only insert; delete the new rows by slug |
| Papers re-filed wrongly | Owner approves the list first | Committed rollback script restores previous topic ids |
| Units feel like three different sites | Shared world, only ink + plate change, greyscale check | Design changes are per-unit CSS files |
| A deploy re-renders every page | Never bump `PAGE_CACHE_VERSION`; deploy outside busy hours | n/a |
| Header crowding | Units go in the utility bar, not the 7-item nav | Remove the tabs component |

## Not in this plan

- A Breast or Pilonidal homepage replacing the hub.
- New statistics, outcomes, testimonials or certificates.
- Moving case URLs under `/breast/...`.
- The Cloudflare zone Browser Cache TTL change (owner declined 2026-11-24).
- Upgrading to Workers Paid (the owner's choice; this plan does not depend on it).

---

## Status log

### 2026-12-02: launched (PR #17, merged `1acf2db`, live 12:08 UTC)

- **Live:** `/breast`, `/pilonidal` (en + ar) with each unit's research, subject index and cases;
  research unit chips; unit tabs in the header utility bar and phone menu; footer and sitemap
  links; unit inks; unit-scoped case listings; Admin topic menu grouped by unit.
- **Database:** migrations 0031 (unit case topics) and 0032 (Pilonidal research topic, 10 papers
  moved; rollback in `supabase/rollbacks/`) applied after the deploy and verified through the API:
  research is now 69 Head & Neck, 41 Breast, 10 Pilonidal.
- **CPU after launch:** new pages render in 38–95 ms, like topic pages; see
  `docs/project/cpu-baseline-2026-12-02.md`. A probe right after the deploy hit the burst ceiling
  (3 × 1102, all its own). Never probe within an hour of a deploy.
- **Not yet:** unit images (D5), quiet CPU re-measure of `/library` and `/pilonidal`, Arabic review
  of the new copy by the team, migration `0030_collaborators` (on main, never applied).

### 2026-12-02 (later): staff by unit, in progress on `feature/staff-units` (committed, not pushed)

- Roster rebuilt from the owner's list: Leadership, Head & Neck Surgeons, Breast Surgeons,
  Specialist Contributors, Clinic Teams, Research Team, Nursing. Each person appears once, with
  every role they hold, and a `units` list (empty = works across the whole team).
- Members without an approved photo show a silhouette (owner's decision; replaces the old
  "portrait or not shown" rule). Hardi M. Zahir and Imad S. Sedeeq are shown again (listed as
  Head & Neck surgeons). Aras J. Qaradaxy kept although not on the list.
- Staff page: unit chips (state in `#breast` etc.), small unit tags on cards. Only portrait members
  are matched to paper authors or emitted as schema.org Person entities.
- **Assumptions to confirm with the owner:** "Seema"/"Sima" and "Daroo"/"Daru" are one person each
  (shown as Sima, Daru); "Dr. Emad" is the existing Imad S. Sedeeq and "Dr. Emad Sadraldeen" a
  second person; Dr. Rebaz (oncologist) is a different person from Dr. Rebaz Omer Muhammed.
  Specialists, pure research staff and nurses are tagged to no unit (shown under every filter).
- **Still to do before shipping:** local visual check (desktop, phone, dark, RTL), full `npm test`,
  PR. Then: full names, credentials and photos for the people shown with first names only.

### 2026-12-02 12:41 UTC: team page and unit navigation live (PR #18, PR #19; main `13b20ed`)

- **Team page:** 39 people from the owner's list (17 photos, 22 silhouettes), unit chips and card
  tags. Hardi M. Zahir and Imad S. Sedeeq shown again per the list.
- **Unit navigation:** homepage doors with paper counts (69 / 41 / 10), a Units dropdown first in
  the main menu (top-bar tabs removed, location link restored), a unit masthead on Breast and
  Pilonidal pages and cases, unit links on Breast and Pilonidal papers. Copy rule from the owner:
  no slogan headings, no comma-list descriptions.
- **Verified live:** all main routes 200 in en and ar; doors, menu, masthead, staff chips and
  paper links present. Not verified: the masthead on a unit case page (no such case published).
- **CPU:** 7 × 1102 between 12:30 and 12:43 UTC: 4 before any merge (background rate) and 3 that
  line up with a deploy-wait loop using unique query strings. Watch deploys with
  `wrangler deployments list` instead.
- **Still open:** unit images (owner's pick), full names and photos for first-name-only staff,
  the name assumptions in PR #18, Arabic review, `0030_collaborators`, a quiet CPU re-measure.
