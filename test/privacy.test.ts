import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("privacy page", () => {
  it("is public and says what is stored, who sees it, and when it is deleted", async () => {
    const res = await exports.default.fetch("https://example.com/privacy");
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("Last updated");
    for (const phrase of ["guestbook notes", "Where each photo was taken, if the host turns that on", "event link", "analytics or ad services", "Resend", "90 days", "Deleting sooner"]) {
      expect(page).toContain(phrase);
    }
  });

  it("warns that an original photo can carry where it was taken", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("when and where it was taken");
    expect(page).toContain("remove the location from the photo before you add it");
  });

  it("says what the phone keeps for Photos I'm in, and when it is deleted", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("the phone keeps the numbers that describe the guest’s own face and which photos it has checked and found, for that event only");
    expect(page).toContain("It never keeps the selfie or anyone else’s face.");
    expect(page).toContain("if the host turns it off, the phone deletes it on the next visit");
  });

  it("shows the site wordmark in its header, before the title", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toMatch(/<header class="band"><a class="wordmark" href="\/">everyone<span class="wm-dot">\.<\/span>camera<\/a><h1>Privacy<\/h1><\/header>/);
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/privacy">Privacy</a>');
  });
});
