import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { FREE_LIMIT } from "../src/features/plans";
import { PRIVACY_CONTACT } from "../src/pages/privacy";
import { LANDING_CSS } from "../src/pages/landing-styles";

describe("terms page", () => {
  it("is public and states the rules", async () => {
    const res = await exports.default.fetch("https://example.com/terms");
    expect(res.status).toBe(200);
    const page = await res.text();
    const phrases = ["Last updated", "offered as is", "responsible for who they share the link with", "illegal content", "against their will", "delete anything in their event", "expires"];
    for (const phrase of phrases) {
      expect(page).toContain(phrase);
    }
  });

  it("says when hosts pay, how refunds work and how to get in touch", async () => {
    const page = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(page).not.toContain("is free and");
    expect(page).toContain(`An event is free while up to ${FREE_LIMIT} guests add photos or notes.`);
    expect(page).toContain("Payments go through Stripe");
    expect(page).toContain("within 14 days of paying");
    expect(page).toContain(`no more than ${FREE_LIMIT} guests have added photos or notes`);
    expect(page).toContain(`<a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a>`);
  });

  it("says a gift never expires and an unused one is refunded on request", async () => {
    const page = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(page).toContain("A gift never expires. Until it is used, the person who paid for it can email us at any time for a full refund.");
  });

  it("says the host can limit what the event link lets people do", async () => {
    const page = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(page).toContain("Anyone with the event link can view and add photos, unless the host limits who can get in or who can add.");
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/terms">Terms</a>');
  });
});

describe("privacy and terms footers", () => {
  it("link to each other", async () => {
    const privacy = await (await exports.default.fetch("https://example.com/privacy")).text();
    const terms = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(privacy).toMatch(/<footer>[\s\S]*<a href="\/terms">Terms<\/a>[\s\S]*<\/footer>/);
    expect(terms).toMatch(/<footer>[\s\S]*<a href="\/privacy">Privacy<\/a>[\s\S]*<\/footer>/);
  });

  it("give each link a 44px tap target", async () => {
    for (const path of ["/privacy", "/terms"]) {
      const page = await (await exports.default.fetch(`https://example.com${path}`)).text();
      expect(page, path).toMatch(/<body class="info">[\s\S]*<\/main><footer>[\s\S]*<\/footer><\/body>/);
    }
    expect(LANDING_CSS).toMatch(/:is\(body\.landing, body\.info\) > footer a:not\(\.wordmark\) \{[^}]*min-height: 44px;/);
  });
});
