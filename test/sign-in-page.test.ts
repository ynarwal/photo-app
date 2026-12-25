import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { codeProgress, emailProgress, photosDeveloped } from "../src/features/auth/client/_sign-in-wall";
import { SIGN_IN_CSS } from "../src/features/auth/sign-in-page";

const ORIGIN = "https://example.com";
const TILES = 40;

async function open(path: string): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}${path}`)).text();
}

async function checkEmail(): Promise<string> {
  const body = new URLSearchParams({ email: "margaret@example.com", code: "000000" });
  const response = await exports.default.fetch(`${ORIGIN}/login/code`, { method: "POST", headers: { accept: "text/html" }, body });
  return response.text();
}

async function finishSigningIn(): Promise<string> {
  const token = "wall-token";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (?, 'wall@example.com', ?)").bind(hash, Date.now() + 60_000).run();
  return open(`/login/verify?token=${token}`);
}

type Wall = { from: number; to: number; turns: number[]; developed: number[]; photos: string[] };

function wallOf(page: string): Wall {
  const [, from, to] = /<div class="wall[^"]*" aria-hidden="true" data-from="(\d+)" data-to="(\d+)" data-nearby-script="\/assets\/sign-in-wall\.[0-9a-f]{16}\.js">/.exec(page)!;
  const tiles = [...page.matchAll(/<span data-turn="(\d+)"( class="developed")?><img src="([^"]+)" alt="" loading="lazy">/g)];
  return {
    from: Number(from),
    to: Number(to),
    turns: tiles.map((tile) => Number(tile[1])),
    developed: tiles.filter((tile) => tile[2]).map((tile) => Number(tile[1])),
    photos: tiles.map((tile) => tile[3]!),
  };
}

const inOrder = (numbers: number[]) => [...numbers].sort((a, b) => a - b);
const upTo = (count: number) => Array.from({ length: count }, (_, i) => i);

describe("the wall of photos beside the sign-in form", () => {
  it("starts with a few photos developed, and goes on from there on each page", async () => {
    const pages = { asking: await open("/login"), sent: await checkEmail(), finishing: await finishSigningIn(), expired: await open("/login/verify?token=none") };
    const expected = { asking: [8, 32], sent: [32, TILES], finishing: [TILES, TILES], expired: [8, 8] };
    for (const [name, page] of Object.entries(pages)) {
      const wall = wallOf(page);
      expect([wall.from, wall.to], name).toEqual(expected[name as keyof typeof expected]);
      expect(inOrder(wall.developed), name).toEqual(upTo(wall.from));
      expect(inOrder(wall.turns), name).toEqual(upTo(TILES));
    }
  });

  it("shows photos from the sample event, never the same one twice in a row or above itself", async () => {
    const { photos } = wallOf(await open("/login"));
    expect(new Set(photos).size).toBe(15);
    for (const across of [1, 5, 6]) expect(photos.filter((photo, i) => photo === photos[i + across]), String(across)).toEqual([]);
    expect((await exports.default.fetch(`${ORIGIN}${photos[0]}`)).headers.get("content-type")).toContain("image/svg+xml");
  });

  it("sets the help line and the send-again form apart under the code form", () => {
    expect(SIGN_IN_CSS).toContain(".signin .sent-help { margin: 24px 0 0; color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }");
    expect(SIGN_IN_CSS).toContain(".signin .sent-note { margin: 12px 0 0; color: var(--fg); font: 600 15px/1.5 var(--font); }");
    expect(SIGN_IN_CSS).toContain(".signin .sent-help ~ form { display: grid; gap: 8px; margin: 12px 0 0; }");
    expect(SIGN_IN_CSS).toContain(".signin .sent-help ~ form button { margin: 0; }");
  });

  it("dims photos only once a script can bring them back", () => {
    const dimming = SIGN_IN_CSS.match(/^.*:not\(\.developed\).*$/gm)!;
    expect(dimming).toHaveLength(2);
    for (const rule of dimming) expect(rule).toContain(".wall[data-scripted] span:not(.developed) img");
  });

  it("doesn't move the photos for someone who asked for less motion", () => {
    expect(SIGN_IN_CSS).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.wall img \{ transition: opacity 200ms, filter 200ms; \}\s*\.wall\[data-scripted\] span:not\(\.developed\) img \{ transform: none; \}/);
  });
});

describe("developing the photos", () => {
  it("follows the email as it is typed, and saves the last photos for an address that could work", () => {
    expect(emailProgress("", false)).toBe(0);
    expect(emailProgress("marga", false)).toBe(0.2);
    expect(emailProgress("m".repeat(60), false)).toBe(0.8);
    expect(emailProgress("margaret@example", true)).toBe(0.64);
    expect(emailProgress("m@example.com", true)).toBe(1);
  });

  it("follows the digits of the code, ignoring spaces", () => {
    expect(codeProgress("")).toBe(0);
    expect(codeProgress("123")).toBe(0.5);
    expect(codeProgress("123 456")).toBe(1);
    expect(codeProgress("1234567")).toBe(1);
  });

  it("turns that into a number of photos between the page's first and last", () => {
    expect(photosDeveloped(8, 32, 0)).toBe(8);
    expect(photosDeveloped(8, 32, 0.5)).toBe(20);
    expect(photosDeveloped(8, 32, 1)).toBe(32);
    expect(photosDeveloped(8, 8, 1)).toBe(8);
  });
});
