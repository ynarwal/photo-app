import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("privacy page", () => {
  it("is public and says what is stored, who sees it, and when it is deleted", async () => {
    const res = await exports.default.fetch("https://example.com/privacy");
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("Last updated");
    for (const phrase of ["guestbook notes", "event link", "analytics or ad services", "Resend", "90 days", "Deleting sooner"]) {
      expect(page).toContain(phrase);
    }
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/privacy">Privacy</a>');
  });
});
