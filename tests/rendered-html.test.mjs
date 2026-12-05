import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import test from "node:test";
import { getCacheHandler, NoOpCacheHandler, setCacheHandler } from "vinext/shims/cache";

async function fetchPath(path, headers = {}, init = {}) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${path}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, { ...init, headers: { accept: "text/html", ...headers, ...(init.headers ?? {}) } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("redirects the bare root to a locale-prefixed path", async () => {
  const response = await fetchPath("/");
  assert.equal(response.status, 307);
  assert.match(response.headers.get("location") ?? "", /\/en$/);
});

test("negotiates locale from Accept-Language, falling back to English", async () => {
  const arabic = await fetchPath("/", { "accept-language": "ar-IQ,ar;q=0.9" });
  assert.match(arabic.headers.get("location") ?? "", /\/ar$/);

  // Kurdish is no longer offered; those clients fall back to English.
  const kurdish = await fetchPath("/", { "accept-language": "ku-IQ,ku;q=0.8" });
  assert.match(kurdish.headers.get("location") ?? "", /\/en$/);

  const unsupported = await fetchPath("/", { "accept-language": "fr-FR,fr;q=0.9" });
  assert.match(unsupported.headers.get("location") ?? "", /\/en$/);
});

test("retired Kurdish URLs redirect onto their English equivalent", async () => {
  // Without an explicit rule these fall through to locale negotiation, which
  // reads "ckb" as a path segment and produces /en/ckb/… — a 404 for every
  // bookmark and indexed link the locale left behind.
  for (const [from, to] of [
    ["/ckb", "/en"],
    ["/ckb/topics", "/en/topics"],
    ["/ckb/topics/thyroid-parathyroid", "/en/topics/thyroid-parathyroid"],
  ]) {
    const response = await fetchPath(from);
    assert.equal(response.status, 308, `${from} should redirect permanently`);
    assert.match(response.headers.get("location") ?? "", new RegExp(`${to}$`), `${from} -> ${to}`);
  }
});

test("server-renders the English home page", async () => {
  const response = await fetchPath("/en");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html[^>]+lang="en"[^>]*dir="ltr"/i);
  // When Vinext bundles self-hosted fonts, their CSS must reference packaged assets.
  const fontUrls = new Set(Array.from(html.matchAll(/url\(([^)]+\.woff2)\)/g), (match) => match[1]));
  for (const url of fontUrls) {
    assert.match(url, /^\/assets\/_vinext_fonts\//);
    await access(new URL(`../dist/client${url}`, import.meta.url));
  }
  assert.match(html, /<h1 id="home-title">Thyroid and head\s&amp;\sneck surgery, through real cases<\/h1>/);
  assert.match(html, /Explore the Library/);
  assert.match(html, /Browse by Topic/);
  // Was /Introducing the clinic/ — that was the section's uppercase kicker,
  // removed along with the other 28 decorative ones. The section it guarded is
  // still here, so the assertion moves to its actual heading.
  assert.match(html, /Meet Smart Surgical Team/);
  assert.doesNotMatch(html, /Discover the people, expertise and care behind our clinic\./);
  // The introduction player is a click-to-play facade now: the first response
  // carries the poster and the button, and nothing from YouTube. The embed
  // only appears once a visitor asks for it.
  assert.match(html, /class="introduction-video-cover"/);
  assert.match(html, /\/events\/smart-health-tower-events-hero\.webp/);
  assert.doesNotMatch(html, /youtube-nocookie\.com/);
  assert.match(html, /href="\/en\/sign-up"/);
  assert.doesNotMatch(html, /class="cta-form"|homepage-join/);
  assert.doesNotMatch(html, /codex-preview|Building your site|react-loading-skeleton/i);
});

test("public hubs expose unique localized SEO metadata and optimized imagery", async () => {
  const routes = ["", "/about", "/contact", "/topics", "/events", "/posters", "/research", "/privacy", "/terms"];

  for (const locale of ["en", "ar"]) {
    const titles = new Set();
    const descriptions = new Set();

    for (const route of routes) {
      const path = `/${locale}${route}`;
      const response = await fetchPath(path);
      assert.equal(response.status, 200, `${path} renders`);
      const html = await response.text();
      const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? "";
      const description = html.match(/<meta name="description" content="([^"]+)"/i)?.[1] ?? "";

      assert.ok(title, `${path} has a title`);
      assert.ok(description, `${path} has a description`);
      assert.ok(!titles.has(title), `${path} has a unique title`);
      assert.ok(!descriptions.has(description), `${path} has a unique description`);
      assert.match(html, new RegExp(`<link rel="canonical" href="[^"]+${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
      assert.match(html, new RegExp(`hrefLang="x-default" href="[^"]+/en${route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));

      titles.add(title);
      descriptions.add(description);
    }
  }

  const home = await (await fetchPath("/en")).text();
  assert.match(home, /gtag\('consent','default'.*analytics_storage:'denied'/);
  assert.match(home, /og-team\.jpg/);
  assert.match(home, /class="editorial-plate"/);

  const events = await (await fetchPath("/en/events")).text();
  assert.match(events, /smart-health-tower-events-hero\.webp/);
});

test("renders the public staff directory with its local portraits", async () => {
  const response = await fetchPath("/en/about");
  assert.equal(response.status, 200);
  const html = await response.text();
  const sections = [...html.matchAll(/<section class="team-group team-group-[^"]+"[\s\S]*?<\/section>/g)].map(([section]) => section);
  assert.deepEqual(sections.map((section) => [
    section.match(/<h3[^>]*>([^<]+)<\/h3>/)?.[1],
    [...section.matchAll(/<h4[^>]*>([^<]+)<\/h4>/g)].map(([, name]) => name),
  ]), [
    ["Head of the Head and Neck and Breast and PNS Surgeries", ["Prof. Dr. Abdulwahid M. Salih"]],
    ["Head and Neck Surgeons", [
      "Dr. Emad S. Seddiq", "Dr. Yadgar A. Saeed", "Dr. Aso S. Muhialdeen", "Dr. Hardi M. Zahir", "Dr. Hiwa Omer Baba", "Dr. Rebaz Omer Muhammed",
      "Dr. Karzan M. Salih", "Dr. Halkawt Omer Ali", "Dr. Nawshirwan Mustafa", "Dr. Muhammed Bag A. Ali", "Dr. Mohammed Star Al-Jaf",
    ]],
    ["Breast Surgeons", ["Dr. Rebaz Omer Muhammed", "Dr. Hiwa Omer Baba", "Dr. Halkawt Omer Ali", "Dr. Shaban L. Tofiq"]],
    ["Head and Neck Clinic Team", [
      "Dr. Osama A. Ali", "Dr. Abdullah O. Hassan", "Dr. Shalaw A. Nasraldeen", "Dr. Shko H. Hassan", "Dr. Mohammed L. Ahmed",
      "Dr. Abdullah A. Qadir", "Dr. Daroo A. Kareem", "Dr. Hawzhan Abubakr Abdalla",
    ]],
    ["Hypothyroidism Clinic", ["Dr. Saeed H. Ali"]],
    ["Hyperthyroidism Clinic", ["Dr. Mohammed H. Ali"]],
    ["Breast Physician", ["Dr. Sara N. Ahmed"]],
    ["Breast Clinic Team", [
      "Dr. Sara N. Ahmed", "Dr. Vanya Ibrahim Jwamer", "Dr. Shilan R. Qadir", "Dr. Harzal H. Fatih", "Dr. Sima Radha HamaKhurshid", "Dr. Banu T. Mazin",
    ]],
    ["Research Team", [
      "Dr. Abdullah A. Qadir", "Dr. Harzal H. Fatih", "Dr. Banu T. Mazin", "Dr. Sima Radha HamaKhurshid",
      "Dr. Daroo A. Kareem", "Dr. Mohammed H. Rifaat", "Dr. Hawzhan Abubakr Abdalla", "Dr. Twana J. Ali", "Dr. Sarkrda Mohammed Jamal",
    ]],
    ["Radiologist", ["Dr. Aras J. Qarakhy"]],
    ["Histopathologist", ["Dr. Ari M. Abdullah"]],
    ["Endocrinologist", ["Dr. Shaho F. Ahmed"]],
    ["Oncologist", ["Dr. Rebaz H. Ali"]],
    ["Nurses", ["Mr. Mohammed Abdulkareem Hama Ali", "Ms. Shajwan Ibraim Sabir"]],
  ]);

  const cards = sections.flatMap((section) =>
    [...section.matchAll(/<article class="team-profile"[\s\S]*?<\/article>/g)].map(([card]) => card));
  for (const [name, portrait] of [
    ["Prof. Dr. Abdulwahid M. Salih", "/staff/Prof. Abdulwahid M. Salih.avif"],
    ["Dr. Shko H. Hassan", "/staff/Shko H. Hassan.avif"],
    ["Dr. Mohammed L. Ahmed", "/staff/Mohammed L. Ahmad.avif"],
    ["Dr. Abdullah O. Hassan", "/staff/Abdullah O. Hassan.avif"],
    ["Dr. Daroo A. Kareem", "/staff/daru.avif"],
    ["Dr. Mohammed H. Rifaat", "/staff/mohammed-research.avif"],
    ["Dr. Hawzhan Abubakr Abdalla", "/staff/hawzhan.avif"],
    ["Dr. Twana J. Ali", "/staff/twana.avif"],
    ["Dr. Sarkrda Mohammed Jamal", "/staff/sarkrda.avif"],
    ["Dr. Rebaz Omer Muhammed", "/staff/rebaz-omer-muhammed.avif"],
    ["Dr. Rebaz H. Ali", "/staff/rebaz-h-ali.avif"],
    ["Dr. Aras J. Qarakhy", "/staff/Aras J. Qaradaxy.avif"],
    ["Dr. Hiwa Omer Baba", "/staff/hiwa-omer-ahmed.avif"],
    ["Dr. Halkawt Omer Ali", "/staff/halkawt.avif"],
    ["Dr. Shaban L. Tofiq", "/staff/shaban.avif"],
    ["Dr. Hardi M. Zahir", "/staff/hardi-m-zahir.avif"],
    ["Dr. Muhammed Bag A. Ali", "/staff/mohammed-beg.avif"],
    ["Dr. Mohammed Star Al-Jaf", "/staff/mohammed-sattar.avif"],
    ["Dr. Emad S. Seddiq", "/staff/Imad S. Sedeeq.avif"],
    ["Mr. Mohammed Abdulkareem Hama Ali", "/staff/mohammed-nursing.avif"],
  ]) {
    const memberCards = cards.filter((card) => card.includes(">" + name + "</h4>"));
    assert.ok(memberCards.length, `${name} should appear in the staff directory`);
    assert.ok(memberCards.every((card) => card.includes(portrait)), `${name} should use their local portrait`);
  }

  assert.match(sections[0], /href="\/en\/about\/abdulwahid-m-salih"/);
  assert.match(cards.find((card) => card.includes(">Dr. Nawshirwan Mustafa</h4>")), /class="team-silhouette"/);
  const graphs = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap(([, json]) => JSON.parse(json)["@graph"] ?? []);
  assert.equal(graphs.filter((node) => node["@type"] === "Person" && node.name === "Rebaz Omer Muhammed").length, 1);
});

test("unit pages render a research subject dropdown and the Pilonidal clinic team", async (t) => {
  const cacheHandler = getCacheHandler();
  setCacheHandler(new NoOpCacheHandler());
  t.after(() => setCacheHandler(cacheHandler));
  for (const [name, value] of Object.entries({ SUPABASE_URL: "https://units.example.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-key" })) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const rows = [
    { id: 1, title: "Breast paper one", topic: { id: "breast", name: "Breast", slug: "breast" }, subtopic: { id: "benign", name: "Benign breast disease" } },
    { id: 2, title: "Breast paper two", topic: { id: "breast", name: "Breast", slug: "breast" }, subtopic: { id: "breast-surgery", name: "Breast surgery" } },
    { id: 3, title: "Pilonidal paper", topic: { id: "pilonidal", name: "Pilonidal sinus", slug: "pilonidal" }, subtopic: null },
  ];
  t.mock.method(globalThis, "fetch", (input) =>
    Response.json(new URL(input).pathname === "/rest/v1/researches" ? rows : []),
  );

  for (const locale of ["en", "ar"]) {
    for (const [unit, subjects] of [["breast", ["Benign breast disease", "Breast surgery"]], ["pilonidal", ["Pilonidal sinus"]]]) {
      const response = await fetchPath("/" + locale + "/" + unit);
      assert.equal(response.status, 200);
      const html = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "");
      const filter = html.match(/<select id="unit-research-subject"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? "";
      assert.match(html, /<label for="unit-research-subject">/);
      assert.deepEqual([...filter.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]), subjects);

      const staff = html.match(/<ul aria-labelledby="unit-clinic-team-title">([\s\S]*?)<\/ul>/)?.[1] ?? "";
      const names = [...staff.matchAll(/<p><bdi[^>]*>([^<]+)<\/bdi><\/p>/g)].map((match) => match[1]);
      assert.deepEqual(names, unit === "pilonidal" ? ["Dr. Osama A. Ali", "Dr. Abdullah O. Hassan", "Dr. Shalaw A. Nasraldeen"] : []);
      assert.ok(html.includes('href="/' + locale + '/research#' + unit + '"'));

      // The unit's own case page: rendered, and marked current in the unit's menu.
      const cases = await fetchPath("/" + locale + "/" + unit + "/cases");
      assert.equal(cases.status, 200);
      const casesHtml = await cases.text();
      assert.match(casesHtml, new RegExp('<a href="/' + locale + '/' + unit + '/cases" aria-current="page">'));
    }
  }
});

test("account deletion requires an authenticated session", async () => {
  const response = await fetchPath("/api/profile", { "content-type": "application/json" }, { method: "DELETE" });
  assert.equal(response.status, 401);
});

test("mobile translation fallback rejects malformed requests before calling its provider", async () => {
  const response = await fetchPath(
    "/api/translate",
    { "content-type": "application/json", accept: "application/json" },
    { method: "POST", body: JSON.stringify({ texts: [] }) },
  );
  assert.equal(response.status, 400);
});

test("renders the bilingual clinical poster archive", async () => {
  for (const [locale, heading] of [["en", "Clinical posters"], ["ar", "ملصقات سريرية"]]) {
    const response = await fetchPath(`/${locale}/posters`);
    assert.equal(response.status, 200);
    const html = await response.text();
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? html;
    assert.match(main, new RegExp(heading));
    assert.match(main, /emc-salivary-glands-cohort\.webp/);
    assert.doesNotMatch(main, /class="poster-featured-label"/);
    assert.doesNotMatch(main, /class="poster-study-type"/);
    assert.doesNotMatch(main, /<small>[^<]*POSTER[^<]*<\/small>/i);
    assert.match(html, new RegExp(`href="/${locale}/posters"`));
    assert.doesNotMatch(main, /class="posters-hero"/);
    assert.match(main, new RegExp(`href="/${locale}/posters/epithelial-myoepithelial-carcinoma-salivary-glands"`));
    assert.match(main, new RegExp(`href="/${locale}/posters/example-thyroid-outcomes-poster"`));
    assert.match(main, /class="poster-card"/);
    assert.doesNotMatch(main, /Open each poster at full resolution/);
    assert.doesNotMatch(main, /POSTER COLLECTION/);
  }
});

test("opens a poster detail page with its image and written sections", async () => {
  const response = await fetchPath("/en/posters/epithelial-myoepithelial-carcinoma-salivary-glands");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Rare Insights: Epithelial-Myoepithelial Carcinoma/);
  assert.match(html, /Study overview/);
  assert.match(html, /Key findings/);
  assert.match(html, /emc-salivary-glands-cohort\.webp/);
  assert.match(html, /Back to all posters/);
  assert.match(html, /poster-image-viewer/);
  assert.doesNotMatch(html, /class="btn btn-outline poster-original"/);
  assert.doesNotMatch(html, /target="_blank"[^>]*aria-label="Open full-resolution poster"/);
});

test("serves both RTL locales with the correct direction and language", async () => {
  const arabic = await fetchPath("/ar");
  assert.equal(arabic.status, 200);
  assert.match(await arabic.text(), /<html[^>]+lang="ar"[^>]*dir="rtl"/i);
});

test("renders exactly one shared footer, locale-correct and free of dropped copy", async () => {
  for (const locale of ["en", "ar"]) {
    const html = await (await fetchPath(`/${locale}`)).text();

    // The footer was extracted out of the home page into SiteFooter. A second
    // one reappearing means the inline copy came back.
    const footers = html.match(/class="site-footer"/g) ?? [];
    assert.equal(footers.length, 1, `${locale} should render one footer`);

    // The brief rules out a join-focused CTA.
    assert.doesNotMatch(html, /Join free/i, `${locale} must not offer "Join free"`);

    // The pre-i18n design hardcoded a Kurdish column onto every page; the
    // locale switcher replaced it, and Kurdish is no longer a locale at all.
    assert.doesNotMatch(html, /footer-kr/, `${locale} must not carry the old Kurdish column`);

    // Links must stay inside the active locale.
    assert.match(html, new RegExp(`href="/${locale}/topics"`), `${locale} links to its own topics`);
  }
});

test("every locale offers a switcher linking to both languages", async () => {
  for (const locale of ["en", "ar"]) {
    const html = await (await fetchPath(`/${locale}`)).text();
    for (const target of ["/en", "/ar"]) {
      assert.match(html, new RegExp(`href="${target}"`), `${locale} should link to ${target}`);
    }
  }
});

test("home page topic links use the shared taxonomy and link to real routes", async () => {
  const html = await (await fetchPath("/en")).text();
  const topics = html.match(/<ul class="editorial-topics">([\s\S]*?)<\/ul>/)?.[1] ?? "";

  for (const slug of [
    "thyroid-parathyroid",
    "salivary-glands",
    "neck-lymphatic",
    "skin-soft-tissue",
  ]) {
    assert.match(topics, new RegExp(`href="/en/topics/${slug}"`));
  }

  assert.doesNotMatch(html, /\b(?:9|12|16|18) lessons\b/i);
  assert.match(html, /href="\/en\/topics"/);
  assert.match(topics, /Thyroidectomy and parathyroid preservation/);
});

test("bare topic index opens on the whole head and neck, with no topic chosen", async () => {
  for (const locale of ["en", "ar"]) {
    const response = await fetchPath(`/${locale}/topics`);
    assert.equal(response.status, 200);
    const html = await response.text();

    // Four published groups, each a crawlable deep-link into its own library.
    assert.equal(
      (html.match(/class="content-topic-option(?:[ "])/g) ?? []).length,
      4,
      `${locale} should render the four topic selectors`,
    );
    assert.match(html, new RegExp(`href="/${locale}/topics/thyroid-parathyroid"`));
    assert.match(html, new RegExp(`href="/${locale}/topics/neck-lymphatic"`));

    assert.doesNotMatch(html, /Upper Aerodigestive Tract/);
    assert.match(html, /\/topic-icons\/thyroid-sst-cropped\.webp/);
    assert.match(html, /\/topic-icons\/parotid-sst-cropped\.webp/);

    // The map waits for a click: no region is focused, so the case library and
    // its filters stay closed and the reader is prompted to choose a region.
    assert.doesNotMatch(html, /class="content-map[^"]*is-focused/, `${locale} starts on the overview`);
    assert.match(html, /class="content-prompt"/, `${locale} prompts for a region`);
    // Against the visible markup, not the whole document: React serialises the
    // entire dictionary into the RSC payload, so every UI string in the site
    // appears inside a <script> on every page whether it is rendered or not.
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, "");
    assert.doesNotMatch(visible, /Case library/);
    assert.doesNotMatch(html, /class="content-search"/);
    assert.doesNotMatch(html, /class="content-case-grid"/);
    assert.doesNotMatch(html, /class="content-topic-option is-active/, `${locale} preselects no topic`);

    // The overview renders four callouts. Keep the short visible labels
    // readable on phones and preserve the full topic names for assistive tech.
    assert.equal(
      (html.match(/class="content-map-callout content-map-callout--(?:left|right)"/g) ?? []).length,
      4,
      `${locale} renders a labelled callout per region`,
    );
    const labels = locale === "ar"
      ? [
          ["الغدة الدرقية", "الغدة الدرقية وجارات الدرقية"],
          ["الغدد اللعابية", "الغدد اللعابية"],
          ["الجهاز اللمفاوي", "جراحة العنق والجهاز اللمفاوي"],
          ["الجلد", "الجلد والأنسجة الرخوة"],
        ]
      : [
          ["Thyroid", "Thyroid &amp; Parathyroid"],
          ["Salivary", "Salivary Glands"],
          ["Lymph", "Neck &amp; Lymphatic Surgery"],
          ["Skin", "Skin &amp; Soft Tissue"],
        ];
    const callouts = visible.match(/<button class="content-map-callout [^"]+"[^>]*>[\s\S]*?<\/button>/g) ?? [];
    for (const [label, fullLabel] of labels) {
      const accessibleName = fullLabel.startsWith(label) ? fullLabel : `${label} · ${fullLabel}`;
      assert.ok(
        callouts.some((callout) =>
          callout.includes(`aria-label="${accessibleName}"`) &&
          callout.includes(`<span class="content-map-tag" aria-hidden="true">${label}</span>`)),
        `${locale} labels ${label}`,
      );
    }
    assert.doesNotMatch(html, /\b\d+ lessons\b/i);
    assert.doesNotMatch(html, />Parathyroid · Thyroid<|>Oral Cavity · Larynx</);
  }
});

test("every topic detail route streams its searchable admin-managed content library", async () => {
  // [slug, English heading, Arabic heading, a current database-aligned subtopic]
  const routes = [
    ["thyroid-parathyroid", "Thyroid &amp; Parathyroid", "الغدة الدرقية وجارات الدرقية", "Papillary Thyroid Carcinoma"],
    ["salivary-glands", "Salivary Glands", "الغدد اللعابية", "Pleomorphic Adenoma"],
    ["neck-lymphatic", "Neck &amp; Lymphatic Surgery", "جراحة العنق والجهاز اللمفاوي", "Congenital Neck Cysts"],
    ["skin-soft-tissue", "Skin &amp; Soft Tissue", "الجلد والأنسجة الرخوة", "Squamous Cell Carcinoma"],
  ];

  for (const locale of ["en", "ar"]) {
    for (const [slug, englishHeading, arabicHeading, condition] of routes) {
      const response = await fetchPath(`/${locale}/topics/${slug}`);
      assert.equal(response.status, 200, `${locale}/${slug} should resolve`);
      const html = await response.text();
      const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? html;

      assert.match(html, new RegExp(locale === "ar" ? arabicHeading : englishHeading));
      assert.equal((main.match(/content-case-card is-skeleton/g) ?? []).length, 3, `${locale}/${slug} renders its loading shape while the library streams`);
      assert.match(html, /class="content-filter-control content-search"/, `${locale}/${slug} streams content search`);
      assert.equal((html.match(/class="content-filter-control content-select"/g) ?? []).length, 3, `${locale}/${slug} streams three filters`);
      assert.match(html, new RegExp(condition), `${locale}/${slug} lists ${condition}`);
      assert.match(
        html,
        locale === "ar" ? /لا يوجد محتوى يطابق هذا البحث\./ : /No content matches this search\./,
        `${locale}/${slug} streams a locale-correct empty state when no database binding is supplied`,
      );
      assert.doesNotMatch(html, /class="content-case-card"/, `${locale}/${slug} does not invent case records`);
      assert.match(html, new RegExp(`href="/${locale}/topics"`));
    }
  }
});

test("topic routes do not render placeholder case records", async () => {
  const html = await (await fetchPath("/en/topics/thyroid-parathyroid")).text();
  assert.doesNotMatch(html, /Recurrent Papillary Thyroid Carcinoma/);
  assert.doesNotMatch(html, /Example cases from the team/);
});

test("thyroid detail keeps the approved topic and case artwork", async () => {
  const html = await (await fetchPath("/en/topics/thyroid-parathyroid")).text();
  assert.match(html, /\/topic-icons\/thyroid-sst-cropped\.webp/);
  assert.match(html, /\/topic-icons\/parathyroid-sst-cropped\.webp/);
  assert.doesNotMatch(html, /_next\/image|_vinext\/image/);
});

test("unknown topic slugs return not found", async () => {
  const response = await fetchPath("/en/topics/not-a-topic");
  assert.equal(response.status, 404);
});

test("unpublished topic groups are not reachable on the public site", async () => {
  const response = await fetchPath("/en/topics/upper-aerodigestive");
  assert.equal(response.status, 404);
});

test("the home events column never shows an empty calendar while the Breast Summit is ahead", async () => {
  // The seeded events are all past, so this exercises the summit stand-in.
  for (const locale of ["en", "ar"]) {
    const html = await (await fetchPath(`/${locale}`)).text();
    // Matched on the markup, not the text: every page still serialises the
    // whole dictionary into its RSC payload, empty-state string included.
    assert.doesNotMatch(html, /class="editorial-empty"/);
    const events = html.match(/<ul class="editorial-update-list editorial-event-list">[\s\S]*?<\/ul>/)?.[0] ?? "";
    assert.match(events, new RegExp(`href="/${locale}/breast-summit"`));
    assert.match(events, locale === "ar" ? /قمة الشرق الأوسط الثانية لأمراض الثدي/ : /Second Middle East Breast Summit/);
    assert.match(events, /Smart Health Tower/);
  }
});

test("the home stats line keeps its three facts", async () => {
  const html = await (await fetchPath("/en")).text();
  const row = html.match(/<ul class="editorial-credentials">[\s\S]*?<\/ul>/)?.[0] ?? "";
  for (const fact of [/15,000\+ operations/, /200\+ published papers/, /Host of the Middle East Thyroid Summit/]) assert.match(row, fact);
});

test("events hub and its two initial records are available in every locale", async () => {
  for (const locale of ["en", "ar"]) {
    const hub = await fetchPath(`/${locale}/events`);
    assert.equal(hub.status, 200);
    const html = await hub.text();
    assert.match(html, locale === "ar" ? /القمة الثانية للغدة الدرقية في الشرق الأوسط/ : /Second Middle East Thyroid Summit/);
    assert.match(html, locale === "ar" ? /القمة الأولى للغدة الدرقية في الشرق الأوسط/ : /First Middle East Thyroid Summit/);
    // The built-in fallback records and their UI chrome follow the active locale.
    assert.match(html, locale === "ar" ? /فعالية سابقة/ : /Past event/);
    assert.match(html, new RegExp(`href="/${locale}/events/second-middle-east-thyroid-summit"`));

    const detail = await fetchPath(`/${locale}/events/second-middle-east-thyroid-summit`);
    assert.equal(detail.status, 200);
    const detailHtml = await detail.text();
    assert.match(detailHtml, locale === "ar" ? /التسجيل في هذه الفعالية/ : /Register for this event/);
    assert.match(detailHtml, locale === "ar" ? /جلسات علمية بقيادة الخبراء/ : /Expert-led scientific panels/);
    assert.match(detailHtml, locale === "ar" ? /محاكاة اجتماعات فريق الأورام/ : /Tumour board simulations/);
    assert.match(detailHtml, /mets\.smarthealth\.group\/register/);
    assert.doesNotMatch(detailHtml, /\$100|\$75|\$30/);
  }
});

test("unknown event slugs return not found", async () => {
  const response = await fetchPath("/en/events/not-an-event");
  assert.equal(response.status, 404);
});

// ---------------------------------------------------------------------------
// News
//
// News is database-backed and has no fallback content. This suite runs without
// Supabase credentials, so `canUseDatabase()` is false and every read returns
// an empty list — which is exactly the contract worth pinning here: the routes,
// the shell, the empty state and the SEO surface must all hold up with nothing
// published, and **nothing may be invented to fill the gap**.
//
// The labelled placeholder set that these tests were originally written
// against was removed on 2026-08-29 (spec §15, §19). The rules it used to
// demonstrate through fixtures — the item-shape rule, the per-field Arabic
// fallback, section resolution, date handling — are now tested directly
// against `app/lib/news-data.ts` in `tests/news-rules.test.mjs`, which is
// stronger: they are asserted on the functions themselves rather than inferred
// from rendered markup.
// ---------------------------------------------------------------------------

test("the news feed renders in both locales with nothing published", async () => {
  for (const locale of ["en", "ar"]) {
    const response = await fetchPath(`/${locale}/news`);
    assert.equal(response.status, 200, `${locale} feed should render`);
    const html = await response.text();

    // The page shell is present regardless of content.
    assert.match(html, /class="news-feed"/);
    assert.match(html, /id="news-feed-heading"/);
    // With no items there is no lead story, no grid and no chip row: a chip
    // that can only ever produce an empty feed is worse than no chip.
    assert.doesNotMatch(html, /class="news-lead(?: |")/);
    assert.doesNotMatch(html, /class="news-grid"/);
    assert.doesNotMatch(html, /class="news-chips"/);
    // The empty state is explicit and in the reader's language.
    assert.match(html, /class="news-empty"/);
    assert.match(html, locale === "ar" ? /لا توجد أخبار بعد/ : /No news yet/);
    // The header still offers News as its own destination.
    assert.match(html, new RegExp(`href="/${locale}/news"`));
  }
});

test("an empty news feed invents nothing to fill itself", async () => {
  // The guard that matters after removing the placeholder set: no example
  // headline, no placeholder disclaimer and no example slug may survive
  // anywhere in the bundle's output. A silent reintroduction of stand-in
  // content on a clinical site is the failure this test exists to catch.
  for (const locale of ["en", "ar"]) {
    const html = await (await fetchPath(`/${locale}/news`)).text();
    assert.doesNotMatch(html, /Example:/, `${locale} feed must carry no example headline`);
    assert.doesNotMatch(html, /This is a placeholder/, `${locale} feed must carry no placeholder note`);
    assert.doesNotMatch(html, /example-(summit|press|publication|arabic|body)/, `${locale} feed must link no example slug`);
  }
  // The homepage banner is driven by the pinned item, so it must be absent too
  // rather than falling back to a stand-in announcement.
  const home = await (await fetchPath("/en")).text();
  assert.doesNotMatch(home, /data-news-banner/);
});

test("the news feed keeps its own localized SEO metadata", async () => {
  // Metadata is code, not content, so it must survive an empty database.
  const english = await (await fetchPath("/en/news")).text();
  assert.match(english, /<title>[^<]*News[^<]*<\/title>/i);
  const arabic = await (await fetchPath("/ar/news")).text();
  assert.match(arabic, /<html[^>]+lang="ar"[^>]*dir="rtl"/i);
  assert.match(arabic, /<title>[^<]*الأخبار[^<]*<\/title>/);
});

test("news item routes 404 rather than rendering an empty shell", async () => {
  // Both an invented slug and a slug that used to belong to the placeholder
  // set: with nothing published, every item URL must be a genuine 404.
  for (const slug of ["not-a-news-item", "example-summit-recap"]) {
    const response = await fetchPath(`/en/news/${slug}`);
    assert.equal(response.status, 404, `/en/news/${slug} should not resolve`);
  }
});

test("the sitemap advertises the news feed but no unpublished item", async () => {
  const sitemap = await (await fetchPath("/sitemap.xml", { accept: "application/xml" })).text();
  // The feed itself is code-defined, so it is listed in both locales.
  assert.match(sitemap, /\/en\/news<\/loc>/);
  assert.match(sitemap, /\/ar\/news<\/loc>/);
  // Item URLs come from the database. With nothing published, none may appear.
  assert.doesNotMatch(sitemap, /\/news\/[a-z0-9-]+<\/loc>/);
});

test("an unmatched path renders a real 404 rather than a bare body", async () => {
  // The runtime answers a path that matches no route with nine bytes of plain
  // text and no layout, because the request never reaches the app tree. A
  // catch-all under [locale] puts it back inside the tree so the not-found
  // boundary can render, and must not cost the page its 404 status.
  for (const [path, marker] of [
    ["/en/no-such-page", "This page does not exist"],
    ["/ar/no-such-page", "هذه الصفحة غير موجودة"],
  ]) {
    const response = await fetchPath(path);
    assert.equal(response.status, 404, `${path} must still be a 404`);
    const html = await response.text();
    assert.match(html, /class="not-found-inner"/, `${path} renders the not-found page`);
    assert.ok(html.includes(marker), `${path} renders it in its own language`);
    assert.match(html, /class="site-footer/, `${path} keeps the site chrome`);
    assert.match(html, /name="robots" content="noindex/, `${path} stays out of the index`);
  }
});

test("the catch-all does not shadow a real route", async () => {
  // A concrete segment must beat the catch-all, or every page becomes a 404.
  for (const path of [
    "/en", "/en/about", "/en/contact", "/en/topics", "/en/topics/thyroid-parathyroid",
    "/en/research", "/en/posters", "/en/news", "/en/events", "/en/library",
    "/en/privacy", "/en/terms", "/en/sign-in", "/en/sign-up", "/ar", "/ar/topics",
  ]) {
    assert.equal((await fetchPath(path)).status, 200, `${path} should still resolve`);
  }
});

test("the library index lists the catalogue instead of 404ing", async () => {
  // /library/<slug> pages are in the sitemap; the parent path used to be a
  // dead end, so a trimmed URL led nowhere.
  for (const [locale, heading] of [["en", "Case library"], ["ar", "مكتبة الحالات"]]) {
    const response = await fetchPath(`/${locale}/library`);
    assert.equal(response.status, 200);
    const visible = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "");
    assert.ok(visible.includes(heading), `${locale} library index renders its heading`);
  }
});

test("a two-day event prints one month name, in the right place per locale", async () => {
  // The range was stitched from two formatted dates, so the month landed on
  // the end date only: "27–August 28, 2026".
  const english = await (await fetchPath("/en/events")).text();
  assert.doesNotMatch(english, /\d+–[A-Z][a-z]+ \d+, \d{4}/, "no day–Month day, year ranges");
  assert.match(english, /August 27\s*–\s*28, 2026/);

  const arabic = await (await fetchPath("/ar/events")).text();
  assert.match(arabic, /27–28 أغسطس 2026/);
});

test("the homepage lists the two soonest upcoming events", async (t) => {
  const cacheHandler = getCacheHandler();
  setCacheHandler(new NoOpCacheHandler());
  t.after(() => setCacheHandler(cacheHandler));

  const env = { SUPABASE_URL: "https://events.example.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const futureYear = new Date().getUTCFullYear() + 1;
  const rows = [
    { slug: "last-event", title: "Last event", starts_at: `${futureYear}-03-01` },
    { slug: "middle-event", title: "Middle event", starts_at: `${futureYear}-02-01` },
    { slug: "next-event", title: "Next event", starts_at: `${futureYear}-01-01` },
    { slug: "past-event", title: "Past event", starts_at: "2024-01-01" },
  ];
  t.mock.method(globalThis, "fetch", (input) =>
    Response.json(new URL(input).pathname === "/rest/v1/events" ? rows : []),
  );

  const response = await fetchPath("/en");
  assert.equal(response.status, 200);
  const html = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "");
  const eventLinks = Array.from(html.matchAll(/href="\/en\/events\/([^"]+)"/g), (match) => match[1]);
  assert.deepEqual(eventLinks, ["next-event", "middle-event"]);
});

test("events stand down to an archive when nothing is upcoming", async () => {
  // Both seeded summits are in the past, so the page must not promise a
  // calendar, must not badge a past event as featured, and must not print the
  // same summit twice.
  const visible = (await (await fetchPath("/en/events")).text()).replace(/<script[\s\S]*?<\/script>/g, "");
  assert.doesNotMatch(visible, /class="featured-event"/, "no featured slot without an upcoming event");
  assert.ok(visible.includes("Conferences and workshops"), "the hero reads as an archive");
  assert.doesNotMatch(visible, /New events,/, "the forward-looking hero is gone");
  assert.equal(
    (visible.match(/Second Middle East Thyroid Summit/g) ?? []).length,
    1,
    "the summit appears once, not as featured and again in the list",
  );
});

test("event type and format are translated everywhere they appear", async () => {
  // `typeLabel` lived inside the explorer, so the featured card and the detail
  // page printed the stored English key straight onto the Arabic site.
  const visible = (await (await fetchPath("/ar/events")).text()).replace(/<script[\s\S]*?<\/script>/g, "");
  assert.doesNotMatch(visible, />Summit</, "no untranslated event type");
  assert.doesNotMatch(visible, />in person</, "no untranslated event format");

  const detail = (await (await fetchPath("/ar/events/second-middle-east-thyroid-summit")).text())
    .replace(/<script[\s\S]*?<\/script>/g, "");
  assert.doesNotMatch(detail, />Summit</, "the detail page translates its type too");
});

test("no national flag stands in for a language", async () => {
  const html = await (await fetchPath("/en")).text();
  assert.doesNotMatch(html, /language-flag|flag-us|flag-iraq/);
  assert.match(html, /language-trigger-text/);
});

test("the Arabic site spells Smart Health Tower one way", async () => {
  // Three spellings were in use, including a half-translated "برج الصحة Smart".
  const html = await (await fetchPath("/ar")).text();
  assert.doesNotMatch(html, /برج الصحة|برج سمارت/);
  assert.match(html, /Smart Health Tower/);
});

test("the question form lives on the contact page in both languages", async () => {
  for (const [locale, dir, heading] of [["en", "ltr", "Ask our team"], ["ar", "rtl", "اسأل فريقنا"]]) {
    const response = await fetchPath(`/${locale}/contact`);
    assert.equal(response.status, 200, `/${locale}/contact`);
    const html = await response.text();
    assert.match(html, new RegExp(`<html[^>]+dir="${dir}"`));
    assert.match(html, /<section id="ask" class="contact-ask-section"/);
    assert.ok(html.includes(heading), `${locale} heading`);
    // The emergency notice comes before the form in the DOM.
    assert.ok(html.indexOf('class="ask-emergency"') < html.indexOf('name="phone"'), `${locale} notice first`);
    // The emergency notice and the form are both server-rendered.
    assert.match(html, /class="ask-emergency"/);
    assert.match(html, /name="phone"/);
    // Answers go by email; the form offers no reply choice any more.
    assert.doesNotMatch(html, /name="replyVia"/);
    assert.doesNotMatch(html, /name="consent"/);
    // The emergency number (122, given by the owner 2026-11-22) is shown as a tel: link.
    assert.match(html, /href="tel:122"/);
  }
});

test("the old ask URL redirects permanently to the form on the contact page", async () => {
  for (const locale of ["en", "ar"]) {
    const response = await fetchPath(`/${locale}/ask`);
    assert.ok([301, 308].includes(response.status), `/${locale}/ask status ${response.status}`);
    assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname, `/${locale}/contact`);
    assert.match(response.headers.get("location"), /#ask$/);
    // The form is the next section down, so the details card points doctors to
    // the MDT page instead of repeating a jump link to the form.
    const html = await (await fetchPath(`/${locale}/contact`)).text();
    assert.match(html, /class="contact-doctors"/, `${locale} doctors row`);
    assert.match(html, new RegExp(`href="/${locale}/mdt"`), `${locale} MDT link`);
  }
});

test("the confirm page never confirms on load and is not indexed", async () => {
  const response = await fetchPath("/en/ask/confirm");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
  assert.match(html, /class="ask-card ask-confirm/);
});

test("the questions API refuses what it should before touching the database", async () => {
  const post = (body) => fetchPath("/api/questions", { "content-type": "application/json" }, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

  const malformed = await post("{not json");
  assert.equal(malformed.status, 400);

  // A filled honeypot is told it worked; nothing is validated or stored.
  const trapped = await post({ website: "http://spam.example" });
  assert.equal(trapped.status, 200);
  assert.deepEqual(await trapped.json(), { ok: true, emailConfirmation: false });

  const invalid = await post({ name: "", phone: "12", replyVia: "email", question: "hi" });
  assert.equal(invalid.status, 422);
  const body = await invalid.json();
  assert.equal(body.code, "invalid");
  assert.deepEqual(Object.keys(body.errors).sort(), ["email", "name", "phone", "question"]);
  assert.equal(invalid.headers.get("cache-control"), "no-store");

  const badToken = await fetchPath("/api/questions/confirm", { "content-type": "application/json" }, { method: "POST", body: JSON.stringify({ token: "short" }) });
  assert.equal(badToken.status, 400);
  assert.deepEqual(await badToken.json(), { status: "invalid" });
});

test("the patient-question inbox refuses anyone without a staff session", async () => {
  for (const init of [{ method: "GET" }, { method: "POST", body: "{}" }, { method: "DELETE" }]) {
    const response = await fetchPath("/api/admin/questions?id=00000000-0000-0000-0000-000000000000", { "content-type": "application/json" }, init);
    assert.equal(response.status, 401, `${init.method} without a token`);
  }
});

test("the MDT page renders in both languages, open to search engines", async () => {
  for (const [locale, dir, heading] of [["en", "ltr", "Multidisciplinary team meeting"], ["ar", "rtl", "اجتماع الفريق متعدد التخصصات"]]) {
    const response = await fetchPath(`/${locale}/mdt`);
    assert.equal(response.status, 200, `/${locale}/mdt`);
    const html = await response.text();
    assert.match(html, new RegExp(`<html[^>]+dir="${dir}"`));
    assert.ok(html.includes(heading), `${locale} heading`);
    assert.doesNotMatch(html, /<meta name="robots" content="noindex/);
    // The "no patient details" notice and the whole form are server-rendered.
    assert.match(html, /id="mdt-notice-title"/);
    // The fact sheet and the jump link to the form are server-rendered too.
    assert.match(html, /class="mdt-facts"/);
    assert.match(html, /href="#mdt-form"/);
    for (const field of ["name", "role", "institution", "country", "email", "phone", "interest", "message", "website"]) {
      assert.match(html, new RegExp(`name="${field}"`), `${locale} field ${field}`);
    }
    // Patients are pointed to the form on /contact, which points doctors back here.
    assert.match(html, new RegExp(`href="/${locale}/contact#ask"`));
    const contact = await (await fetchPath(`/${locale}/contact`)).text();
    assert.match(contact, new RegExp(`href="/${locale}/mdt"`), `${locale} contact → mdt`);
  }
});

test("the MDT API traps bots silently and refuses junk before touching the database", async () => {
  const post = (body) => fetchPath("/api/mdt", { "content-type": "application/json" }, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

  assert.equal((await post("{not json")).status, 400);
  assert.equal((await post("[]")).status, 400);

  // Honeypot and fill-time trap: told it worked, nothing validated or stored.
  for (const trap of [{ website: "http://spam.example", elapsedMs: 9000 }, { elapsedMs: 400 }, {}]) {
    const response = await post(trap);
    assert.equal(response.status, 200, JSON.stringify(trap));
    assert.deepEqual(await response.json(), { ok: true });
  }

  const invalid = await post({ elapsedMs: 9000, name: "", role: "ceo", email: "nope", message: "hi" });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.headers.get("cache-control"), "no-store");
  const body = await invalid.json();
  assert.equal(body.code, "invalid");
  assert.deepEqual(Object.keys(body.errors).sort(), ["country", "email", "institution", "interest", "message", "name", "role"]);

  const spammy = await post({
    elapsedMs: 9000, name: "A", role: "other", institution: "Clinic", country: "Iraq", email: "a@b.example", interest: "other",
    message: "cheap https://1.example https://2.example https://3.example",
  });
  assert.equal(spammy.status, 422);
  assert.deepEqual((await spammy.json()).errors, { message: "tooManyLinks" });
});

test("the MDT inbox refuses anyone without a staff session", async () => {
  for (const init of [{ method: "GET" }, { method: "POST", body: "{}" }, { method: "DELETE" }]) {
    const response = await fetchPath("/api/admin/mdt?id=00000000-0000-0000-0000-000000000000", { "content-type": "application/json" }, init);
    assert.equal(response.status, 401, `${init.method} without a token`);
  }
});

test("the Breast Summit page renders the collaboration dashboard in both languages", async () => {
  for (const [locale, dir, summitHeading] of [
    ["en", "ltr", "Second Middle East Breast Summit"],
    ["ar", "rtl", "قمة الشرق الأوسط الثانية لأمراض الثدي"],
  ]) {
    const summit = await fetchPath(`/${locale}/breast-summit`);
    assert.equal(summit.status, 200, `/${locale}/breast-summit`);
    const summitHtml = await summit.text();
    assert.match(summitHtml, new RegExp(`<html[^>]+dir="${dir}"`));
    assert.ok(summitHtml.includes(summitHeading), `${locale} summit heading`);
    assert.match(summitHtml, /\/mebs-logo\.webp/, `${locale} hero renders optimized MEBS logo`);
    assert.match(summitHtml, /class="summit-plate-day"[^>]*dir="ltr"/, `${locale} date range isolates LTR order`);
    assert.match(summitHtml, /https:\/\/ibs\.smarthealth\.group\/register/, `${locale} links to official registration`);
    assert.match(summitHtml, /"@type":"Event"/, `${locale} Event JSON-LD`);
    assert.match(summitHtml, /class="cmap cmap-dashboard"/, `${locale} collaboration dashboard`);
    assert.match(summitHtml, /class="cmap-panel-foot"/, `${locale} written-consent footer`);
    assert.doesNotMatch(summitHtml, /collaboration"/, `${locale} no standalone collaboration link`);

    const removed = await fetchPath(`/${locale}/collaboration`);
    assert.equal(removed.status, 404, `/${locale}/collaboration removed`);
  }
});
