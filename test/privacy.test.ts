import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../src/core/kept-days";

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

  it("says what Stripe receives, and how long free and paid events are kept", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("We send Stripe the host’s email address, the size of the event and the price.");
    expect(page).toContain("Never a card number.");
    const words = page.replace(/\s+/g, " ");
    expect(words).toContain(`deleted for good ${FREE_KEPT_DAYS} days after its last day, and a paid event ${PAID_KEPT_DAYS} days after.`);
    expect(words).toContain(`A host can extend a paid event once, by ${EXTENSION_DAYS} days.`);
    expect(words).toContain("Events made or paid for before we shortened these times keep the later date they were given.");
    expect(words).toContain("If the host changes an event’s date, the day it is deleted moves with it, earlier or later.");
  });

  it("says what we keep for a gift, what Stripe gets, and that Stripe holds the giver's email and card", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("For each event given as a gift: the email address of the person it’s for, the giver’s name and note, and which event it was used on.");
    expect(page).toContain("Stripe holds the giver’s email address and card details, not us.");
    expect(page).toContain("We send Stripe the size of the event, the price, the email address of the person it’s for, and the giver’s name and note.");
    expect(page).toContain("Records of packs and gifts are kept, so a used one stays used.");
  });

  it("says when a guest's email address is stored", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("A guest’s email address, if the host invites them by email or they ask to be emailed about new photos.");
  });

  it("lists the photos guests add and their thumbnails among what we store", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    const whatWeStore = page.split("<h2>What we store</h2>")[1]?.split("</ul>")[0];
    expect(whatWeStore).toContain("The photos guests upload, and the thumbnails we make from them.");
  });

  it("warns that an original photo can carry where it was taken", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("when and where it was taken");
    expect(page).toContain("remove the location from the photo before you add it");
  });

  it("says each event keeps its dates and the host's time zone, what the time zone is for and when it goes", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    const words = page.replace(/\s+/g, " ");
    expect(words).toContain("For each event: its name, its dates (including the last day, if the host set one) and the host’s time zone.");
    expect(words).toContain("We use the time zone only to send the host’s emails at the right local time, and it is deleted with the event.");
  });

  it("says a paid event's host can save where photos were taken, and how that is limited", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    const words = page.replace(/\s+/g, " ");
    expect(page).toContain("<h2>Photo locations</h2>");
    expect(words).toContain("The host of a paid event can save where new photos were taken, so they can go on a map.");
    expect(words).toContain("It is off unless the host turns it on. When it is on, guests are told on the event page before they upload.");
    expect(words).toContain("A photo’s location is saved only if the guest’s phone stored it in the photo. It is deleted with the event.");
  });

  it("says what the phone keeps for Photos I'm in, and when it is deleted", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("the phone keeps the numbers that describe the guest’s own face and which photos it has checked and found, for that event only");
    expect(page).toContain("It never keeps the selfie or anyone else’s face.");
    expect(page).toContain("if the host turns it off, the phone deletes it on the next visit");
  });

  it("shows the site wordmark in its header, before the title", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toMatch(/<header class="band"><div class="brand"><a class="wordmark" href="\/">everyone<span class="wm-dot">\.<\/span>camera<\/a><nav aria-label="Site">(?:(?!<h1>)[^])*<h1>Privacy<\/h1><\/header>/);
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/privacy">Privacy</a>');
  });
});
