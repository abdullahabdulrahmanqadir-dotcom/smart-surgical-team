import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

/**
 * The unit themes. A unit may change the interactive ink and nothing else:
 * signal colours (rose error, honey caution, olive success) and the copper
 * conversion accent stay the same in every unit, so a validation message or
 * the one decisive action reads identically wherever it appears. Every ink
 * must keep WCAG AA text contrast on every ground, in both themes.
 */
// Comments are stripped first: a comment above a rule would otherwise be read as part of its selector.
const css = (await readFile(new URL("../app/globals.css", import.meta.url), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");

const ALLOWED = new Set(["--primary", "--primary-strong", "--primary-soft", "--primary-ring", "--on-primary", "--unit-ink"]);

/** Declarations of the first rule whose selector list contains `selector` exactly. */
function declarations(selector) {
  // `;` is excluded from the selector so a preceding `@import …;` is not read as part of it.
  for (const match of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const selectors = match[1].split(",").map((part) => part.replace(/\s+/g, " ").trim());
    if (!selectors.includes(selector) && !selectors.some((part) => part === `:is(${selector}`)) continue;
    return Object.fromEntries([...match[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  }
  return undefined;
}

/** A theme token's value, following `var(--x)` references; dark falls back to light. */
function rootValue(name, dark) {
  const value = (dark ? declarations('[data-theme="dark"]')?.[name] : undefined) ?? declarations(":root")?.[name];
  const reference = value?.match(/^var\((--[\w-]+)\)$/);
  return reference ? rootValue(reference[1], dark) : value;
}

function luminance(hex) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [1, 3, 5].map((index) => channel(parseInt(hex.slice(index, index + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const UNITS = ["breast", "pilonidal"];

for (const unit of UNITS) {
  for (const dark of [false, true]) {
    const label = `${unit} (${dark ? "dark" : "light"})`;
    const selector = dark ? `[data-theme="dark"] [data-unit="${unit}"]` : `[data-unit="${unit}"]`;

    test(`${label}: the unit block exists and touches only the ink`, () => {
      const block = declarations(selector);
      assert.ok(block, `no rule for ${selector}`);
      for (const name of Object.keys(block)) assert.ok(ALLOWED.has(name), `${label} must not redefine ${name}`);
      for (const name of ["--primary", "--primary-strong", "--primary-soft", "--primary-ring", "--unit-ink"]) {
        assert.ok(block[name], `${label} is missing ${name}`);
      }
    });

    test(`${label}: ink and hover ink meet 4.5:1 on every ground`, () => {
      const block = declarations(selector);
      const grounds = ["--bg", "--bg-muted", "--surface", "--surface-2"].map((name) => rootValue(name, dark));
      for (const ink of [block["--primary"], block["--primary-strong"]]) {
        for (const ground of grounds) {
          assert.match(ground, /^#[0-9a-f]{6}$/i, `ground ${ground} should be a hex`);
          assert.ok(contrast(ink, ground) >= 4.5, `${label}: ${ink} on ${ground} is ${contrast(ink, ground).toFixed(2)}:1`);
        }
      }
    });

    test(`${label}: text on a filled button meets 4.5:1`, () => {
      const block = declarations(selector);
      const onPrimary = block["--on-primary"] ?? rootValue("--on-primary", dark) ?? rootValue("--on-primary", false);
      assert.ok(contrast(onPrimary, block["--primary"]) >= 4.5, `${label}: ${onPrimary} on ${block["--primary"]}`);
    });
  }
}

test("the unit inks stay clear of the signal and conversion colours", () => {
  // Perceptual distance (CIE76 ΔE) from the error rose, caution honey and conversion copper.
  const lab = (hex) => {
    const lin = (value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const [r, g, b] = [1, 3, 5].map((index) => lin(parseInt(hex.slice(index, index + 2), 16)));
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
    const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
    const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const distance = (a, b) => Math.hypot(...lab(a).map((value, index) => value - lab(b)[index]));
  for (const unit of UNITS) {
    const ink = declarations(`[data-unit="${unit}"]`)["--primary"];
    for (const signal of ["--brand-rose", "--brand-honey", "--accent"]) {
      const value = rootValue(signal, false);
      assert.ok(distance(ink, value) >= 20, `${unit} ink ${ink} is too close to ${signal} ${value}`);
    }
  }
});
