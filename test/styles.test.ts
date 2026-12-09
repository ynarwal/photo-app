import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("serves the shared stylesheet on the login page", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain("<style>");
  expect(page).toContain("min-height: 44px");
  expect(page).toContain("font-size: 16px");
});

it("themes pages with dark and light palettes, pill buttons and an accent focus border", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain("--accent:");
  expect(page).toContain("prefers-color-scheme: light");
  expect(page).toContain("border-radius: 999px");
  expect(page).toContain("input:focus { outline: none; border-color: var(--accent); }");
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function vars(block: string) {
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): #([0-9a-f]{3}|[0-9a-f]{6})\b/gi)].map((m) => [
      m[1],
      "#" + (m[2].length === 3 ? [...m[2]].map((c) => c + c).join("") : m[2]),
    ]),
  );
}

it("keeps accent text and links at 4.5:1 contrast in both schemes", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  const dark = vars(page.match(/^:root \{[^\n]*$/m)![0]);
  const light = { ...dark, ...vars(page.match(/prefers-color-scheme: light\) \{[^\n]*$/m)![0]) };
  for (const v of [dark, light]) {
    expect(contrast(v["accent-fg"], v.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v.accent, v.bg)).toBeGreaterThanOrEqual(4.5);
  }
});

it("gives pill links the same focus outline as buttons", async () => {
  const page = await (await exports.default.fetch("https://example.com/")).text();
  expect(page).toContain("a.cta:focus-visible");
  expect(page).toContain("a.pill:focus-visible");
});

it("keeps date inputs inside their card and left-aligned on iOS Safari", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain('input[type="date"] { appearance: none; -webkit-appearance: none; min-width: 0; text-align: left; }');
  expect(page).toContain('input[type="date"]::-webkit-date-and-time-value { text-align: left; margin: 0; }');
});

it("serves the shared stylesheet on the landing page", async () => {
  const page = await (await exports.default.fetch("https://example.com/")).text();
  expect(page).toContain("min-height: 44px");
});

it("keeps the viewer comment button compact so the input fills the row", async () => {
  const page = await (await exports.default.fetch("https://example.com/login")).text();
  expect(page).toContain("#comment-form button { width: auto; flex: none;");
  expect(page).toContain("#comment-form input { flex: 1; min-width: 0;");
});
