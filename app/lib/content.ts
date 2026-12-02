import { unstable_cache } from "next/cache";
import { getSupabaseServerClient } from "../../lib/supabase/server";
import { noteDegradedRead } from "../../lib/render-health";
import { CACHE_TAGS } from "./cache-tags";
import type { CaseSection, ContentCard, ContentKind, ContentRecord } from "./content-types";
import { getUnitTopicSlugs } from "./topic-tree";
import { unitOfTopicSlugs, type UnitId } from "./units";

/**
 * Server-side content reads.
 *
 * Import this only from server components and route handlers. Anything a
 * client component needs — the types, `CASE_SUMMARY_FIELDS` — lives in
 * `./content-types`, which carries no server imports. Reaching for this module
 * from a `"use client"` file drags `next/cache` into the browser bundle, where
 * `AsyncLocalStorage` does not exist.
 */

export * from "./content-types";

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}` : `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function canUseContentDatabase() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

type OneOrMany<T> = T | T[] | null;
type ContributorRow = { display_name: string | null; credentials: string | null; biography: string | null; photo_url: string | null };
type TopicRow = { name: string | null; slug: string | null };
type ChapterRow = { title: string; position: number; starts_at_seconds: number };
type MediaRow = { id: string; storage_path: string; kind: "image" | "document"; public_url: string; alt_text: string | null; caption: string | null; sort_order: number };

/** Columns shared by both projections. */
type ContentBaseRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  kind: ContentKind;
  video_url: string | null;
  thumbnail_source: "youtube" | "image" | "before_after" | null;
  thumbnail_media_path: string | null;
  thumbnail_before_path?: string | null;
  thumbnail_after_path?: string | null;
  duration_seconds: number | null;
  reading_minutes: number | null;
  level: string | null;
  published_at: string | null;
  access_level: "public" | "members_only" | null;
  is_teaching: boolean | null;
  content_topics: OneOrMany<{ topics: OneOrMany<TopicRow> }>;
};

/** Only the two columns needed to resolve `thumbnail_media_path` to a URL. */
type CardRow = ContentBaseRow & {
  content_media: { storage_path: string; public_url: string }[] | null;
};

type FullRow = ContentBaseRow & {
  poster_url: string | null;
  justify_body?: boolean | null;
  poster_cta_text?: string | null;
  poster_cta_url?: string | null;
  case_presentation: string | null;
  case_imaging: string | null;
  case_procedure: string | null;
  case_histopathology: string | null;
  case_outcome: string | null;
  case_sections: unknown;
  contributors: OneOrMany<ContributorRow>;
  content_contributors: OneOrMany<{ contributors: OneOrMany<ContributorRow> }>;
  content_chapters: ChapterRow[] | null;
  content_media: MediaRow[] | null;
};

const BASE_COLUMNS =
  "id,title,slug,summary,kind,video_url,thumbnail_source,thumbnail_media_path,thumbnail_before_path,thumbnail_after_path,duration_seconds,reading_minutes,level,published_at,access_level,is_teaching,content_topics(topics(name,slug))";

const CARD_SELECT = `${BASE_COLUMNS},content_media(storage_path,public_url)`;

// `contributors` must be disambiguated: migration 0006 added the
// content_contributors join table, so content_items now has two paths to
// contributors (the lead-author FK and the many-to-many join). Without the
// explicit constraint name PostgREST rejects the embed as ambiguous and the
// whole query fails.
// `case_sections` arrives with migration 0010. Selecting a column the database
// does not have fails the whole query, which would take every case page down in
// the window between a deploy and the migration being applied. The first such
// failure drops the column for the life of the process and the read is retried
// without it, so cases keep rendering from their legacy columns.
let caseSectionsColumn = true;
function missingCaseSections(message: string) { return /case_sections/.test(message) && /does not exist/i.test(message); }
// Migration 0015 adds these two nullable fields. Keep current poster data
// readable while a code deployment arrives before its database migration.
let posterCtaColumns = true;
function missingPosterCtaColumns(message: string) { return /poster_cta_(text|url)/.test(message) && /does not exist/i.test(message); }
// Migration 0024 adds `justify_body`. Same treatment: a code deployment that
// reaches production before its migration must not take every case page down,
// so the first failure drops the column and the read is retried without it.
// The site-wide default is justified, which is what `mapJustifyBody` falls
// back to, so a case reads the same either way until the migration lands.
let justifyBodyColumn = true;
function missingJustifyBody(message: string) { return /justify_body/.test(message) && /does not exist/i.test(message); }

const FULL_SELECT_BASE =
  `${BASE_COLUMNS},poster_url,case_presentation,case_imaging,case_procedure,case_histopathology,case_outcome` +
  ",contributors!content_items_contributor_id_fkey(display_name,credentials,biography,photo_url)" +
  ",content_contributors(contributors(display_name,credentials,biography,photo_url))" +
  ",content_chapters(title,position,starts_at_seconds)" +
  ",content_media(id,storage_path,kind,public_url,alt_text,caption,sort_order)";
const FULL_SELECT = () => {
  const posterCta = posterCtaColumns ? ",poster_cta_text,poster_cta_url" : "";
  const justify = justifyBodyColumn ? ",justify_body" : "";
  const sections = caseSectionsColumn ? ",case_sections" : "";
  return FULL_SELECT_BASE.replace(",poster_url", `,poster_url${posterCta}${justify}`).replace(",case_outcome", `,case_outcome${sections}`);
};

// `case_sections` is free-form JSON as far as the database is concerned, so
// nothing about its shape can be assumed here. Anything malformed is dropped
// and the row falls back to its five legacy columns.
function readCaseSections(value: unknown): CaseSection[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const sections = value.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const row = entry as Record<string, unknown>;
    const label = typeof row.label === "string" ? row.label.trim() : "";
    const body = typeof row.body === "string" ? row.body.trim() : "";
    const key = typeof row.key === "string" && row.key ? row.key : label.toLowerCase();
    return label && body ? [{ key, label, body }] : [];
  });
  return sections.length ? sections : undefined;
}

function firstOf<T>(value: OneOrMany<T>): T | undefined {
  return (Array.isArray(value) ? value[0] : value) ?? undefined;
}

function toArray<T>(value: OneOrMany<T>): T[] {
  return Array.isArray(value) ? value : value ? [value] : [];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Published rows change only when an editor saves, so a short shared cache
    keeps almost every visitor off the database entirely. */
const REVALIDATE_SECONDS = 60;
export const CONTENT_CACHE_TAG = CACHE_TAGS.content;

function mapBase(row: ContentBaseRow, artwork: ThumbnailUrls): ContentCard {
  const topics = toArray(row.content_topics)
    .map((entry) => firstOf(entry.topics))
    .filter((topic): topic is TopicRow & { name: string; slug: string } => Boolean(topic?.name && topic.slug));
  const primaryTopic = topics[0];
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary ?? "",
    kind: row.kind,
    topic: primaryTopic?.name ?? "Clinical education",
    topicSlug: primaryTopic?.slug ?? "topics",
    topics,
    duration: formatDuration(row.duration_seconds) || (row.reading_minutes ? `${row.reading_minutes} min read` : ""),
    durationSeconds: row.duration_seconds ?? undefined,
    readingMinutes: row.reading_minutes ?? undefined,
    publishedAt: row.published_at ?? undefined,
    level: row.level ?? "Clinical education",
    videoUrl: row.video_url ?? undefined,
    thumbnailSource: row.thumbnail_source === "image" || row.thumbnail_source === "before_after" ? row.thumbnail_source : "youtube",
    thumbnailUrl: artwork.thumbnailUrl,
    beforeUrl: artwork.beforeUrl,
    afterUrl: artwork.afterUrl,
    accessLevel: row.access_level ?? "public",
    isTeaching: row.is_teaching ?? false,
  };
}

type ThumbnailUrls = { thumbnailUrl?: string; beforeUrl?: string; afterUrl?: string };

/** Chosen artwork is stored as storage paths; the matching media rows carry the
    URLs they are actually served from. A before/after pair resolves two. */
function thumbnailUrlFor(
  row: { thumbnail_source: string | null; thumbnail_media_path: string | null; thumbnail_before_path?: string | null; thumbnail_after_path?: string | null },
  media: { storage_path: string; public_url: string }[] | null,
): ThumbnailUrls {
  const urlFor = (path: string | null | undefined) => (path ? media?.find((item) => item.storage_path === path)?.public_url : undefined);
  if (row.thumbnail_source === "before_after") return { beforeUrl: urlFor(row.thumbnail_before_path), afterUrl: urlFor(row.thumbnail_after_path) };
  if (row.thumbnail_source === "image") return { thumbnailUrl: urlFor(row.thumbnail_media_path) };
  return {};
}

/**
 * Throws when the query fails, and that is deliberate — see `safeCards`.
 *
 * Returning `[]` on failure is what a caller wants, but this function's result
 * goes straight into `unstable_cache`, and an empty array is a perfectly valid
 * thing to cache. One timeout at a cold start would therefore publish "this
 * site has no content" to every reader for the whole revalidate window. A
 * throw is not cached, so the next request simply tries again.
 */
async function fetchCards(): Promise<ContentCard[]> {
  if (!canUseContentDatabase()) return [];
  const { data, error } = await getSupabaseServerClient()
    .from("content_items")
    .select(CARD_SELECT)
    .eq("status", "published")
    .eq("access_level", "public")
    .order("published_at", { ascending: false });
  // A query error used to be indistinguishable from "no content published
  // yet" — the exact PostgREST ambiguous-embed failure this file once had.
  if (error) throw new Error(`published content cards query failed: ${error.message}`);
  if (!data) throw new Error("published content cards query returned no payload");
  // An empty `data` is not an error: it is a site with nothing published yet,
  // and caching that is correct.
  return (data as unknown as CardRow[]).map((row) => mapBase(row, thumbnailUrlFor(row, row.content_media)));
}

async function fetchRecord(identifier: string, includeMembersOnly: boolean): Promise<ContentRecord | null> {
  if (!canUseContentDatabase()) return null;
  const run = async () => {
    let query = getSupabaseServerClient()
      .from("content_items")
      .select(FULL_SELECT())
      .eq("status", "published");
    if (!includeMembersOnly) query = query.eq("access_level", "public");
    // Single-item lookups used to pull the whole catalogue and `.find()` in JS.
    // `id` is a uuid column, so only compare it when the input actually is one.
    query = UUID_PATTERN.test(identifier) ? query.or(`id.eq.${identifier},slug.eq.${identifier}`) : query.eq("slug", identifier);
    return query.limit(1);
  };
  let { data, error } = await run();
  if (error && caseSectionsColumn && missingCaseSections(error.message)) {
    console.warn("content_items.case_sections is missing — apply migration 0010. Reading the legacy case columns instead.");
    caseSectionsColumn = false;
    ({ data, error } = await run());
  }
  if (error && posterCtaColumns && missingPosterCtaColumns(error.message)) {
    console.warn("content_items poster CTA columns are missing — apply migration 0015. Reading posters without the optional link.");
    posterCtaColumns = false;
    ({ data, error } = await run());
  }
  if (error && justifyBodyColumn && missingJustifyBody(error.message)) {
    console.warn("content_items.justify_body is missing — apply migration 0024. Reading every record as justified, the default.");
    justifyBodyColumn = false;
    ({ data, error } = await run());
  }
  if (error && caseSectionsColumn && missingCaseSections(error.message)) {
    console.warn("content_items.case_sections is missing — apply migration 0010. Reading the legacy case columns instead.");
    caseSectionsColumn = false;
    ({ data, error } = await run());
  }
  // Thrown rather than returned as null for the reason given on `fetchCards`:
  // a cached null is a 404 that outlives the failure that caused it.
  if (error) throw new Error(`published content record query failed: ${error.message}`);
  const row = (data as unknown as FullRow[] | null)?.[0];
  // A genuine miss, on the other hand, is worth caching.
  if (!row) return null;

  const leadContributor = firstOf(row.contributors);
  const selectedContributors = toArray(row.content_contributors)
    .map((entry) => firstOf(entry.contributors))
    .filter((contributor): contributor is ContributorRow & { display_name: string } => Boolean(contributor?.display_name));
  // Content created before multi-contributor support still has only the
  // legacy lead-author FK, so preserve it as a graceful fallback.
  const namedLead = leadContributor?.display_name ? [{ ...leadContributor, display_name: leadContributor.display_name }] : [];
  const contributorRows = selectedContributors.length ? selectedContributors : namedLead;
  const contributors = contributorRows.map((contributor) => {
    const name = contributor.display_name;
    return {
      name,
      role: contributor.credentials ?? "Contributor",
      initials: name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "ST",
      photoUrl: contributor.photo_url ?? undefined,
    };
  });
  const chapters = [...(row.content_chapters ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((chapter) => ({ time: formatDuration(chapter.starts_at_seconds), title: chapter.title, progress: row.duration_seconds ? Math.round((chapter.starts_at_seconds / row.duration_seconds) * 100) : 0 }));
  const presenter = contributors[0] ?? { name: "Smart Surgical Team", role: "Contributor", initials: "ST" };

  return {
    ...mapBase(row, thumbnailUrlFor(row, row.content_media)),
    presenter: { name: presenter.name, role: presenter.role, bio: leadContributor?.biography ?? "", initials: presenter.initials },
    contributors,
    posterUrl: row.poster_url ?? undefined,
    posterCtaText: row.poster_cta_text ?? undefined,
    posterCtaUrl: row.poster_cta_url ?? undefined,
    // Justified unless the editor turned it off. A row from a database without
    // the column reads as the default rather than as "off".
    justifyBody: row.justify_body ?? true,
    chapters,
    caseSummary: {
      presentation: row.case_presentation ?? undefined,
      imaging: row.case_imaging ?? undefined,
      procedure: row.case_procedure ?? undefined,
      histopathology: row.case_histopathology ?? undefined,
      outcome: row.case_outcome ?? undefined,
    },
    caseSections: readCaseSections(row.case_sections),
    media: [...(row.content_media ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((item) => ({ id: item.id, storagePath: item.storage_path, kind: item.kind, publicUrl: item.public_url, altText: item.alt_text ?? undefined, caption: item.caption ?? undefined })),
  } satisfies ContentRecord;
}

const cachedCards = unstable_cache(fetchCards, ["published-content-cards"], { revalidate: REVALIDATE_SECONDS, tags: [CONTENT_CACHE_TAG] });
const cachedRecord = unstable_cache(fetchRecord, ["published-content-record"], { revalidate: REVALIDATE_SECONDS, tags: [CONTENT_CACHE_TAG] });

/**
 * The degradation the callers actually want, applied *outside* the cache so a
 * failure costs one empty response instead of a cached one. When the cache
 * already holds a good result, `unstable_cache` keeps serving it and this never
 * runs at all.
 */
async function safeCards(): Promise<ContentCard[]> {
  try {
    return await cachedCards();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    // An empty catalogue is the right answer for this one response and the
    // wrong thing to cache as the site's HTML. See `lib/render-health.ts`.
    noteDegradedRead();
    return [];
  }
}

/** Published items are the single public source of truth. */
export async function getLibraryContent(): Promise<ContentCard[]> {
  return safeCards();
}

/**
 * Cards that belong to one unit (see `unitOfTopicSlugs`).
 *
 * Filters the same cached catalogue every other listing reads, rather than
 * issuing a per-unit query: the catalogue is ~90 items, and a join filter in
 * Supabase would drop the untagged items and posters the hub library has always
 * listed. Revisit together with TOPIC_QUERY_SCALABILITY_HANDOFF.md if the
 * catalogue grows by an order of magnitude.
 */
export async function getUnitContent(unit: UnitId): Promise<ContentCard[]> {
  const [cards, unitSlugs] = await Promise.all([safeCards(), getUnitTopicSlugs()]);
  return cards.filter((card) => unitOfTopicSlugs(card.topics.map(({ slug }) => slug), unitSlugs) === unit);
}

/** Cards for one topic group, resolved without shipping the whole catalogue. */
export async function getTopicContent(topicSlugs: string[]): Promise<ContentCard[]> {
  const wanted = new Set(topicSlugs);
  return (await safeCards()).filter((item) => item.topics.some(({ slug }) => wanted.has(slug)));
}

/** As `safeCards`, for a single record. */
async function safeRecord(identifier: string, includeMembersOnly: boolean) {
  try {
    return await cachedRecord(identifier, includeMembersOnly);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    noteDegradedRead();
    return null;
  }
}

export async function getContent(identifier: string) {
  return (await safeRecord(identifier, false)) ?? undefined;
}

/** Used only after the API has verified that the caller has a member session. */
export async function getContentForMember(identifier: string) {
  return (await safeRecord(identifier, true)) ?? undefined;
}
