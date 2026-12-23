import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS } from "../src/features/demo";
import { GUEST_LIMITS } from "../src/features/plans";
import { landingPage } from "../src/pages/landing";
import { HERO_LEAD, HERO_TITLE } from "../src/pages/landing-copy";
import { LANDING_CSS } from "../src/pages/landing-styles";

describe("landing hero", () => {
  it("names the site with the wordmark instead of a bold app name", () => {
    const page = landingPage(false);
    const brand = page.slice(page.indexOf('<div class="brand">'), page.indexOf('<div class="hero-text">'));
    expect(brand).toContain('<a class="wordmark" href="/">everyone<span class="wm-dot">.</span>camera</a>');
    expect(brand).not.toContain("<strong>");
    expect(brand).toContain(">Sign in</a>");
  });

  it("puts the hero on the ground with no band fill or border, and the page's side margins", () => {
    expect(LANDING_CSS).toContain(".landing .band { padding: env(safe-area-inset-top) var(--pad) 0; background: var(--bg); color: var(--fg); border-bottom: 0; }");
    expect(LANDING_CSS).toContain(".landing .hero { --pad: max(80px, calc((100vw - 1280px) / 2));");
    expect(LANDING_CSS).toContain("@media (max-width: 1199px) { .landing .hero { --pad: 48px; } }");
    expect(LANDING_CSS).toContain("@media (max-width: 719px) { .landing .hero { --pad: 20px; } }");
  });

  it("makes the header row 60px with Sign in as a quiet button", () => {
    expect(LANDING_CSS).toContain(":is(.landing, .info) .brand { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); height: 60px; }");
    expect(LANDING_CSS).toMatch(/:is\(\.landing, \.info\) \.brand a:not\(\.wordmark\) \{[^}]*color: var\(--muted\); font: 550 15px\/1 var\(--font\);/);
    expect(LANDING_CSS).toContain("@media (hover: hover) { :is(.landing, .info) .brand a:not(.wordmark):hover { background: var(--surface-2); color: var(--fg); } }");
    expect(LANDING_CSS).toContain(":is(.landing, .info) .brand a:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }");
  });

  it("keeps the header links apart, and pulls only the last one's padding past the page edge", () => {
    expect(LANDING_CSS).toContain(":is(.landing, .info) .brand nav { display: flex; gap: var(--space-sm); }");
    const everyLink = /:is\(\.landing, \.info\) \.brand a:not\(\.wordmark\) \{([^}]*)\}/.exec(LANDING_CSS)?.[1];
    expect(everyLink).toContain("padding: 0 14px;");
    expect(everyLink).toContain("white-space: nowrap;");
    expect(everyLink).not.toContain("margin");
    expect(LANDING_CSS).toContain(":is(.landing, .info) .brand a:last-child { margin-right: -14px; }");
  });

  it("sets the headline in Display type and the lede in Lead type", () => {
    expect(LANDING_CSS).toContain(".landing .band h1 { margin: 12px 0 var(--space-md); color: var(--fg); font: 200 clamp(52px, 6.2vw, 90px)/1 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line;");
    expect(HERO_TITLE.split("\n")).toEqual(["Everyone’s photos,", "all in one place."]);
    expect(LANDING_CSS).toContain(".landing .lead { margin: 0; max-width: 27rem; color: var(--muted); font: 400 18px/1.5 var(--font);");
    expect(HERO_LEAD.match(/[.!?]/g)).toHaveLength(1);
  });

  it("makes the hero buttons large, primary and secondary, stacked on phones", () => {
    expect(LANDING_CSS).toContain(".landing .hero .ctas a.cta { gap: 10px; min-height: 52px; padding: 0 22px; border: 1px solid var(--accent); border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font);");
    expect(LANDING_CSS).toContain(".landing .hero .ctas a.cta.ghost { border-color: var(--hairline); background: var(--raised); box-shadow: var(--shadow-key); color: var(--fg); }");
    expect(LANDING_CSS).toContain(".landing .hero .ctas { flex-direction: column; }");
    expect(LANDING_CSS).toContain("@media (min-width: 600px) { .landing .hero .ctas { flex-direction: row; } }");
    expect(LANDING_CSS).toContain(".landing .hero .ctas a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }");
  });

  it("draws each phone as a device frame with a thin dark bezel and Shadow 2", () => {
    expect(LANDING_CSS).toContain(".landing .device { width: fit-content; padding: 10px; border-radius: 44px; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), var(--shadow-2);");
    expect(LANDING_CSS).toContain(".landing .screen { position: relative; overflow: hidden; border-radius: 34px;");
    expect(LANDING_CSS).toContain(".landing .table-link:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }");
  });

  it("sets the kinds of event in thin headline type, the chosen one underlined, and the QR on a white rounded tile", () => {
    expect(LANDING_CSS).toContain(".hero-tabs label { position: relative; display: grid; place-items: center; min-height: 48px; margin: 0; color: var(--muted); font: 300 30px/1 var(--font-display); white-space: nowrap; cursor: pointer; }");
    expect(LANDING_CSS).toContain(".hero-tabs label:has(:checked)::after { transform: none; }");
    expect(LANDING_CSS).toContain(".scan-qr { flex: none; width: 5rem; line-height: 0; background: #fff; padding: 6px; border-radius: var(--radius-control);");
    expect(LANDING_CSS).toMatch(/\.scan \{ display: flex;[^}]*color: var\(--muted\); font: 400 13px\/1\.5 var\(--font\);/);
  });

  it("keeps Create an event above the table and Try the sample after them, in reading order", () => {
    const page = landingPage(false);
    const order = ['class="hero-text"', "Create an event</span><svg", 'class="hero-tabs"', 'class="table"', "Try the sample</a>", "<main>"].map((part) => page.indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(page).toContain('".landing :is(.band, .hero-create, .closing)"');
  });

  it("says what it costs right after the button that starts an event, to visitors and signed-in hosts, on every kind's page", () => {
    for (const isHost of [false, true]) {
      for (const shown of ["home", ...SAMPLE_KINDS] as const) {
        const page = landingPage(isHost, undefined, shown);
        const start = page.indexOf('<div class="ctas hero-create">');
        const hero = page.slice(start, page.indexOf('<div class="hero-play">', start)).replace(/<svg.*?<\/svg>|<[^>]*>/gs, "");
        const button = isHost ? "Your events" : "Create an event";
        expect(hero.trim(), shown).toBe(`${button}\nFree for up to ${GUEST_LIMITS.free} guests. Pay once for more. Guests never pay.`);
      }
    }
  });

  it("animates nothing but transform and opacity", () => {
    const hero = LANDING_CSS.slice(LANDING_CSS.indexOf(".landing .hero {"), LANDING_CSS.indexOf(".landing ::selection"));
    const keyframes = [...hero.matchAll(/@keyframes [\w-]+ \{ [\w%]+ \{ ([^}]*) \} \}/g)].map((match) => match[1]!);
    expect(keyframes).toEqual(["transform: scale(1.3);"]);
    const moving = [...hero.matchAll(/transition: ([^;]+);/g)].flatMap((match) => match[1]!.replace(/\([^)]*\)/g, "").split(",").map((part) => part.trim().split(" ")[0]!));
    expect(new Set(moving)).toEqual(new Set(["none", "opacity", "transform"]));
  });

  it("lies each photo on the table as a small white-edged print, and the gap in gold above them", () => {
    expect(LANDING_CSS).toContain(".landing .snap { padding: calc(0.7 * var(--unit)); background: var(--print-white); box-shadow: var(--shadow-1); cursor: pointer; }");
    expect(LANDING_CSS).toMatch(/\.landing \.table #add \{ z-index: 1;[^}]*background: var\(--gold\); box-shadow: var\(--shadow-add\); color: var\(--on-gold\); \}/);
    expect(LANDING_CSS).toContain(".landing .table #add::before { content: \"\"; position: absolute; inset: -30%; }");
  });

  it("shows one sketch at a time, the one for the shape on the table", () => {
    expect(LANDING_CSS).toContain(".landing .sketches g { opacity: 0;");
    for (const kind of SAMPLE_KINDS) expect(LANDING_CSS).toContain(`.landing [data-shape="${kind}"] .sketch-${kind}`);
  });

  it("pulses the gold gap three times and then keeps it still, and not at all with reduced motion", () => {
    expect(LANDING_CSS).toContain("animation: hero-ask 1.6s var(--ease) 3;");
    expect(LANDING_CSS).not.toMatch(/hero-ask[^;]*infinite/);
    expect(LANDING_CSS).toContain("@media (prefers-reduced-motion: reduce) {\n  .hero-tabs label::after, .landing :is(.loose, .sketches g) { transition: none; }\n  .landing .table #add svg { animation: none; }");
  });

  it("tints selected text with the safelight", () => {
    expect(LANDING_CSS).toContain(".landing ::selection { background: color-mix(in srgb, var(--gold) 30%, transparent); }");
  });
});
