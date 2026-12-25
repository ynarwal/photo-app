import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { KIND_PATHS, SAMPLE_KINDS } from "../src/features/demo";
import { LANDING_CSS } from "../src/pages/landing-styles";

const PAGES = ["/", ...SAMPLE_KINDS.map((kind) => KIND_PATHS[kind]), "/pricing", "/gift", "/organisers", "/feedback", "/privacy", "/terms"];

function footerLinks(page: string): string[] {
  const footer = page.slice(page.lastIndexOf("<footer>"), page.lastIndexOf("</footer>"));
  return [...footer.matchAll(/<a href="([^"]+)">/g)].map((match) => match[1]!);
}

describe("the marketing pages' footer", () => {
  it("links every kind of event's page, pricing, gifts, organisers, our contact address, privacy and terms from every marketing page", async () => {
    for (const path of PAGES) {
      const links = footerLinks(await (await exports.default.fetch(`https://example.com${path}`)).text());
      expect(links, path).toEqual(expect.arrayContaining([...Object.values(KIND_PATHS), "/pricing", "/gift", "/organisers", "/feedback", "mailto:hello@example.test", "/privacy", "/terms"]));
    }
  });

  it("keeps every footer link at least 44px tall", () => {
    expect(LANDING_CSS).toMatch(/:is\(body\.landing, body\.info\) > footer a:not\(\.wordmark\) \{[^}]*min-height: 44px;/);
  });
});
