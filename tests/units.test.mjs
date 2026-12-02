import assert from "node:assert/strict";
import test from "node:test";

/**
 * Units: Head & Neck is the hub, Breast and Pilonidal Sinus are units of the
 * same team. A case has no unit column; it belongs to the unit of the topic
 * group it is filed under, so these mappings are what keep one unit's cases
 * out of another unit's pages.
 */
const { UNITS, UNIT_IDS, isUnitId, unitForResearchTopicSlug } = await import("../app/lib/units.ts");
const { RESEARCH_PALETTES } = await import("../app/lib/research-palettes.ts");

test("there are exactly three units and head & neck is the hub", () => {
  assert.deepEqual(UNIT_IDS, ["head-neck", "breast", "pilonidal"]);
  assert.equal(UNITS["head-neck"].path, "");
  assert.equal(UNITS.breast.path, "breast");
  assert.equal(UNITS.pilonidal.path, "pilonidal");
});

test("every unit's research palette exists", () => {
  for (const id of UNIT_IDS) assert.ok(UNITS[id].researchPalette in RESEARCH_PALETTES, `${id} palette is missing`);
});

test("research topics map to units, unknown topics fall back to the hub", () => {
  assert.equal(unitForResearchTopicSlug("breast"), "breast");
  assert.equal(unitForResearchTopicSlug("pilonidal"), "pilonidal");
  assert.equal(unitForResearchTopicSlug("thyroid"), "head-neck");
  assert.equal(unitForResearchTopicSlug(""), "head-neck");
  assert.equal(unitForResearchTopicSlug(null), "head-neck");
  assert.equal(unitForResearchTopicSlug(undefined), "head-neck");
});

test("isUnitId accepts only the three units", () => {
  assert.ok(isUnitId("breast"));
  assert.ok(isUnitId("head-neck"));
  assert.ok(!isUnitId("pns"));
  assert.ok(!isUnitId("toString"));
  assert.ok(!isUnitId(undefined));
});

/** WCAG relative luminance contrast, for the white cover title on a palette's glow. */
function contrast(foreground, background) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((index) => channel(parseInt(hex.slice(index, index + 2), 16)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

// Cover titles are large display type, so WCAG's large-text floor (3:1) is the
// bar at the gradient's brightest corner. The pre-existing honey glow sits at
// 3.14:1, just over it; the new indigo is at 7.6:1.
test("white cover titles stay readable on every research palette", () => {
  for (const [name, palette] of Object.entries(RESEARCH_PALETTES)) {
    assert.ok(contrast("#ffffff", palette.glow) >= 3, `${name} glow fails 3:1`);
    assert.ok(contrast("#ffffff", palette.base) >= 4.5, `${name} base fails 4.5:1`);
  }
  assert.ok(contrast("#ffffff", RESEARCH_PALETTES.indigo.glow) >= 4.5, "the unit palette should meet 4.5:1");
});

const { TOPIC_GROUPS, PUBLIC_TOPIC_GROUPS, FEATURED_TOPICS, topicGroupsForUnit, unitForTopicSlug } = await import("../app/lib/topics.ts");

test("every topic group names a real unit, and the four original groups are head & neck", () => {
  for (const group of TOPIC_GROUPS) assert.ok(isUnitId(group.unit), `${group.slug} has no unit`);
  for (const slug of ["thyroid-parathyroid", "salivary-glands", "neck-lymphatic", "skin-soft-tissue"]) {
    assert.equal(unitForTopicSlug(slug), "head-neck", slug);
  }
});

test("the new units have topic groups that stay off the public site until launch", () => {
  assert.ok(TOPIC_GROUPS.some((group) => group.unit === "breast"));
  assert.ok(TOPIC_GROUPS.some((group) => group.unit === "pilonidal"));
  assert.deepEqual(topicGroupsForUnit("breast"), []);
  assert.deepEqual(topicGroupsForUnit("pilonidal"), []);
  assert.ok(PUBLIC_TOPIC_GROUPS.every((group) => group.unit === "head-neck"));
  assert.ok(FEATURED_TOPICS.every((group) => group.unit === "head-neck"));
  assert.deepEqual(topicGroupsForUnit("head-neck").map((group) => group.slug), PUBLIC_TOPIC_GROUPS.map((group) => group.slug));
});

test("a subtopic resolves to its group's unit, and an unknown slug to the hub", () => {
  const breast = TOPIC_GROUPS.find((group) => group.unit === "breast");
  const pilonidal = TOPIC_GROUPS.find((group) => group.unit === "pilonidal");
  assert.equal(unitForTopicSlug(breast.slug), "breast");
  assert.equal(unitForTopicSlug(breast.subTopics[0].slug), "breast");
  assert.equal(unitForTopicSlug(pilonidal.subTopics[0].slug), "pilonidal");
  assert.equal(unitForTopicSlug("papillary-carcinoma"), "head-neck");
  assert.equal(unitForTopicSlug("not-a-topic"), "head-neck");
});

test("topic slugs are unique across every unit", () => {
  const slugs = TOPIC_GROUPS.flatMap((group) => [group.slug, ...group.subTopics.map((topic) => topic.slug)]);
  assert.equal(new Set(slugs).size, slugs.length);
});

const { unitOfTopicSlugs } = await import("../app/lib/units.ts");

test("a case belongs to the unit of its topics; anything else stays in the hub", () => {
  const unitSlugs = {
    "head-neck": new Set(["thyroid-parathyroid", "goiter"]),
    breast: new Set(["breast", "granulomatous-mastitis"]),
    pilonidal: new Set(["pilonidal-sinus", "pilonidal-sacrococcygeal"]),
  };
  assert.equal(unitOfTopicSlugs(["goiter"], unitSlugs), "head-neck");
  assert.equal(unitOfTopicSlugs(["granulomatous-mastitis"], unitSlugs), "breast");
  assert.equal(unitOfTopicSlugs(["pilonidal-sacrococcygeal"], unitSlugs), "pilonidal");
  // Untagged items and posters were always listed in the hub library; they stay there.
  assert.equal(unitOfTopicSlugs([], unitSlugs), "head-neck");
  assert.equal(unitOfTopicSlugs(["an-unknown-slug"], unitSlugs), "head-neck");
  // A case filed under a hub topic and a unit topic belongs to the unit, so it
  // is never listed in two units' pages.
  assert.equal(unitOfTopicSlugs(["goiter", "breast"], unitSlugs), "breast");
  // Filed under two units (the admin warns about this): the first unit in site order wins.
  assert.equal(unitOfTopicSlugs(["pilonidal-sinus", "breast"], unitSlugs), "breast");
});

const { groupByUnit } = await import("../app/lib/units.ts");

test("publications group by the unit of their top-level research topic, hub first", () => {
  const papers = [
    { id: 1, topic: { slug: "breast" } },
    { id: 2, topic: { slug: "thyroid" } },
    { id: 3, topic: null },
    { id: 4, topic: { slug: "pilonidal" } },
    { id: 5, topic: { slug: "salivary" } },
    { id: 6, topic: { slug: "breast" } },
  ];
  const groups = groupByUnit(papers, (paper) => paper.topic?.slug);
  assert.deepEqual(groups.map((group) => group.unit), ["head-neck", "breast", "pilonidal"]);
  // Order inside a unit is the input order (the page already sorts newest first).
  assert.deepEqual(groups[0].items.map((paper) => paper.id), [2, 3, 5]);
  assert.deepEqual(groups[1].items.map((paper) => paper.id), [1, 6]);
  assert.deepEqual(groups[2].items.map((paper) => paper.id), [4]);
});

test("a unit with nothing filed under it is left out rather than shown empty", () => {
  const groups = groupByUnit([{ topic: { slug: "thyroid" } }, { topic: { slug: "breast" } }], (paper) => paper.topic?.slug);
  assert.deepEqual(groups.map((group) => group.unit), ["head-neck", "breast"]);
  assert.deepEqual(groupByUnit([], () => undefined), []);
});

const { TEAM_GROUPS: ROSTER, STAFF_MEMBERS, PORTRAIT_MEMBERS, featuredTeamMembers } = await import("../app/lib/team.ts");
const { existsSync } = await import("node:fs");

test("the roster has valid units and real portraits for each listing", () => {
  for (const group of ROSTER) {
    const names = group.members.map((member) => member.name);
    assert.equal(new Set(names).size, names.length, `a person is listed twice in ${group.key}`);
  }
  for (const member of ROSTER.flatMap((group) => group.members)) {
    assert.ok(Array.isArray(member.units), `${member.name} has no units array`);
    for (const unit of member.units) assert.ok(isUnitId(unit), `${member.name}: unknown unit ${unit}`);
    if (member.portrait) assert.ok(existsSync(new URL(`../public${member.portrait}`, import.meta.url)), `${member.name}: missing ${member.portrait}`);
  }
  const head = ROSTER[0].members[0];
  assert.deepEqual(head.units, ["head-neck", "breast", "pilonidal"]);
  for (const [group, unit] of [["breast-surgeons", "breast"], ["head-neck-surgeons", "head-neck"]]) {
    const surgeons = ROSTER.find(({ key }) => key === group).members;
    assert.deepEqual(surgeons.slice(0, 2).map((member) => member.units), [[unit], [unit]]);
  }
});

test("only portrait members are matched to authors, and the homepage still shows three faces", () => {
  assert.ok(PORTRAIT_MEMBERS.every((member) => member.portrait));
  assert.equal(new Set(STAFF_MEMBERS.map((member) => member.name)).size, STAFF_MEMBERS.length);
  assert.equal(PORTRAIT_MEMBERS.filter((member) => member.name === "Dr. Rebaz Omer Muhammed").length, 1);
  assert.ok(PORTRAIT_MEMBERS.some((member) => member.name === "Dr. Mohammed H. Rifaat"));
  const featured = featuredTeamMembers(ROSTER);
  assert.deepEqual(featured.map((member) => member.name), ["Prof. Abdulwahid M. Salih", "Yadgar A. Saeed", "Aso S. Muhialdeen"]);
});
