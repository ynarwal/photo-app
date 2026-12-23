import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { escapeHtml } from "../src/core/html";
import { SAMPLES } from "../src/features/demo";
import { accessNews, parseWay } from "../src/features/demo/client/_access-demo";
import { landingPage } from "../src/pages/landing";
import { LANDING_DEMO_CSS } from "../src/pages/landing-demo-styles";
import { LANDING_CSS } from "../src/pages/landing-styles";

const PAID_TAG = '<span class="paid-tag">Paid</span>';
const TOKENS = { password: "a1".repeat(16), invite: "b2".repeat(16), nobody: "c3".repeat(16) };

function accessSection(): string {
  const page = landingPage(false);
  const start = page.indexOf('<section class="access demo"');
  return page.slice(start, page.indexOf("</section>", start));
}

function strangerScreen(way: string): string {
  const stranger = accessSection().split('<figure class="door stranger">')[1] ?? "";
  return stranger.split('<div class="gate" data-way="').find((part) => part.startsWith(`${way}"`)) ?? "";
}

async function openPage(token: string): Promise<string> {
  return (await exports.default.fetch(`https://example.com/e/${token}`)).text();
}

async function addEvent(token: string, column: "password_hash" | "invite_only", value: string | number): Promise<void> {
  await env.DB.prepare(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, ${column}) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind("access-demo@example.com", "Gated party", "2026-06-01", token, Date.now(), "guests_25", value)
    .run();
}

function expectSameWords(demo: string, real: string, words: string[]): void {
  for (const text of words) {
    expect(demo, text).toContain(text);
    expect(real, text).toContain(text);
  }
}

describe("landing demo of who gets in", () => {
  it("offers the three ways in, the free one chosen, and marks only the other two Paid", () => {
    const choices = [...accessSection().matchAll(/<label><input type="radio" name="access" value="(\w+)"( checked)?><span>([^<]+)<\/span>(<span class="[\w-]+">\w+<\/span>)<\/label>/g)].map((match) => match.slice(1));
    expect(choices).toEqual([
      ["link", " checked", "Link only", '<span class="free-tag">Free</span>'],
      ["password", undefined, "Password", PAID_TAG],
      ["invite", undefined, "Invite-only", PAID_TAG],
    ]);
  });

  it("says plainly that anyone with the link gets in when there is only a link", () => {
    expect(accessSection()).toContain("Anyone with the link gets in. Nobody else can.");
  });

  it("shows a stranger the same words the app's own pages use", async () => {
    await addEvent(TOKENS.password, "password_hash", "x");
    await addEvent(TOKENS.invite, "invite_only", 1);
    expectSameWords(strangerScreen("link"), await openPage(TOKENS.nobody), ["Link not working", "This link may be old or mistyped. Ask the host for the current link or QR code."]);
    expectSameWords(strangerScreen("password"), await openPage(TOKENS.password), ["This event is password protected.", "Password", "Continue"]);
    expectSameWords(strangerScreen("invite"), await openPage(TOKENS.invite), ["everyone.camera", "This event is invite-only. Enter your email and we’ll send your personal link if you’re invited.", "Email me my link"]);
  });

  it("never shows a stranger the event's photos, and names the event only on the password screen, as the app does", () => {
    const stranger = accessSection().split('<figure class="door stranger">')[1] ?? "";
    expect(stranger).not.toContain("/photos/");
    expect(strangerScreen("password")).toContain(`<b data-say="name">${escapeHtml(SAMPLES.wedding.name)}</b>`);
    for (const way of ["link", "invite"]) expect(strangerScreen(way)).not.toContain("Maya");
  });

  it("tells screen readers what happens on both phones", () => {
    expect(accessNews("link")).toBe("The guest gets in. A stranger who guesses at a link sees “Link not working”.");
    expect(accessNews("password")).toContain("A stranger who only has the link is asked for the password.");
    expect(accessNews("invite")).toContain("A stranger who only has the event’s link is asked for an invited email address.");
    expect(["link", "password", "invite", "nonsense"].map(parseWay)).toEqual(["link", "password", "invite", "link"]);
    expect(accessSection()).toContain('<p class="demo-news" role="status"></p>');
  });

  it("draws the door open with the guest inside before any script runs, and labels both people for each way in", () => {
    const view = accessSection().split('<div class="door-view" aria-hidden="true">')[1]?.split('<div class="ways"')[0] ?? "";
    const labels = [...view.matchAll(/<span class="bubble of-(guest|stranger)"><svg.*?<\/svg>([^<]+)</g)].map(([, who, label]) => `${who}: ${label}`);
    expect(labels).toEqual(["guest: Has the link", "stranger: Guesses a link", "guest: Knows the password", "stranger: Only has the link", "guest: Has their own link", "stranger: Only has the event’s link"]);
    for (const part of ["door-guest", "door-stranger", "door-left", "door-right"]) expect(view.split(`class="${part}"`), part).toHaveLength(2);
    expect(LANDING_DEMO_CSS).toContain(".landing :is(.door-left, .door-right) { transform-box: fill-box; transform: scaleX(0.12); }");
  });

  it("loads its script only near the screen, and switches screens without it", () => {
    expect(accessSection()).toMatch(/data-nearby-script="\/assets\/access-demo\.[0-9a-f]+\.js"/);
    expect(landingPage(false)).not.toMatch(/<script[^>]*src="\/assets\/access-demo/);
    expect(LANDING_DEMO_CSS).toContain('.landing .access:has([value="invite"]:checked) [data-way="invite"] { display: revert; }');
  });
});

describe("landing demo styles", () => {
  it("sets the headings in Headline type and lays each demo in a sunken tray", () => {
    expect(LANDING_CSS).toContain("font: 300 clamp(38px, 3.6vw, 54px)/1.04 var(--font-display);");
    expect(LANDING_DEMO_CSS).toContain("border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess);");
    expect(LANDING_DEMO_CSS).toMatch(/\.landing :is\(\.paid-tag, \.free-tag\) \{[^}]*background: var\(--gold\); color: var\(--on-gold\);/);
  });

  it("animates nothing but transform and opacity", () => {
    const frames = [...LANDING_DEMO_CSS.matchAll(/@keyframes [\w-]+ \{(.*)\}$/gm)].flatMap((match) => [...match[1]!.matchAll(/([\w-]+): /g)].map((property) => property[1]!));
    expect(frames.length).toBeGreaterThan(0);
    expect(new Set([...frames, "opacity", "transform"])).toEqual(new Set(["opacity", "transform"]));
    const moving = [...LANDING_DEMO_CSS.matchAll(/transition: ([^;]+);/g)].flatMap((match) => match[1]!.replace(/\([^)]*\)/g, "").split(",").map((part) => part.trim().split(" ")[0]!));
    expect(new Set(moving)).toEqual(new Set(["none", "opacity", "transform"]));
  });
});
