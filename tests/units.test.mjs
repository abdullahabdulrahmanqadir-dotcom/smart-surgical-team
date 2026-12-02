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
