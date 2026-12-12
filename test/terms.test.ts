import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("terms page", () => {
  it("is public and states the rules", async () => {
    const res = await exports.default.fetch("https://example.com/terms");
    expect(res.status).toBe(200);
    const page = await res.text();
    const phrases = ["Last updated", "free and offered as is", "responsible for who they share the link with", "illegal content", "against their will", "delete anything in their event", "expires"];
    for (const phrase of phrases) {
      expect(page).toContain(phrase);
    }
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/terms">Terms</a>');
  });
});
