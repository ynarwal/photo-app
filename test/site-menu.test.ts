import { exports } from "cloudflare:workers";
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { KIND_PATHS, SAMPLE_KINDS } from "../src/features/demo";

const MARKETING_PAGES = ["/", ...SAMPLE_KINDS.map((kind) => KIND_PATHS[kind]), "/pricing", "/gift", "/organisers", "/feedback", "/privacy", "/terms"];
const PAGES = [["Pricing", "/pricing"], ["Gift an event", "/gift"], ["For organisers", "/organisers"]];
const HOST = "session=menu-session";

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'menu@example.com', ?)").bind(await hashToken("menu-session"), Date.now() + 60_000).run();
});

async function pageAt(path: string, cookie = ""): Promise<string> {
  const response = await exports.default.fetch(`https://example.com${path}`, { headers: { cookie } });
  expect(response.status, path).toBe(200);
  return response.text();
}

type Link = { name: string; href: string; isCurrent: boolean };

function linksIn(markup: string): Link[] {
  return [...markup.matchAll(/<a href="([^"]*)"([^>]*)>(?:<span>)?([^<]*)/g)].map(([, href = "", rest = "", name = ""]) => ({ name, href, isCurrent: rest.includes('aria-current="page"') }));
}

function menusOf(page: string): { row: Link[]; sheet: Link[] } {
  const [bar = "", afterBar = ""] = page.split('<dialog id="site-menu"');
  return { row: linksIn(bar.slice(bar.indexOf('<nav aria-label="Site">'))), sheet: linksIn(afterBar.slice(0, afterBar.indexOf("</dialog>"))) };
}

describe("the site menu", () => {
  it("has the same links on every marketing page, in a row and in a sheet, and marks the page open", async () => {
    for (const path of MARKETING_PAGES) {
      const { row, sheet } = menusOf(await pageAt(path));
      const expected = [...PAGES, ["Sign in", "/login"]].map(([name, href]) => ({ name, href, isCurrent: href === path }));
      expect(row, path).toEqual(expected);
      expect(sheet, path).toEqual(expected);
    }
  });

  it("offers a signed-in host their events in place of signing in", async () => {
    for (const path of MARKETING_PAGES) {
      const { row, sheet } = menusOf(await pageAt(path, HOST));
      for (const links of [row, sheet]) expect(links.at(-1), path).toEqual({ name: "Your events", href: "/host", isCurrent: false });
    }
  });

  it("opens and closes without a script, from buttons that name what they do", async () => {
    const page = await pageAt("/pricing");
    expect(page).toContain('<button type="button" class="menu-open" popovertarget="site-menu" aria-haspopup="dialog">Menu</button>');
    expect(page).toMatch(/<dialog id="site-menu" class="sheet" popover aria-label="Menu">/);
    expect(page).toContain('popovertarget="site-menu" popovertargetaction="hide">Close</button>');
  });
});
