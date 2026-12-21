import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const GENERIC_LABELS = ["ok", "confirm", "submit", "save", "yes", "delete"];

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function buttonTexts(html: string) {
  const matches = html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g);
  return Array.from(matches, (m) => (m[1] ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().toLowerCase());
}

describe("button labels", () => {
  it("never labels a button OK, Confirm, Submit or Yes, and names the action on the main buttons", async () => {
    const token = "b1".repeat(16);
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(await hash("tok-labels"), "labels@example.com", Date.now() + 3600_000)
      .run();
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
      .bind("labels@example.com", "Labels", "2026-08-01", token, Date.now())
      .first<{ id: number }>();
    const host = { cookie: "session=tok-labels" };
    const hostPageAt = (path: string) => exports.default.fetch(`${ORIGIN}/host/events/${event!.id}${path}`, { headers: host }).then((r) => r.text());
    const hostPages = [await hostPageAt(""), await hostPageAt("/guest-page"), await hostPageAt("/settings"), await hostPageAt("/stats")];
    const hostPage = await hostPageAt("/settings");
    const guestPage = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Zoe" } }).then((r) => r.text());
    const hostGuestPage = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: `guest_name=Zoe; ${host.cookie}` } }).then((r) => r.text());

    const labels = [...hostPages, guestPage, hostGuestPage].flatMap(buttonTexts);
    expect(labels.length).toBeGreaterThan(10);
    const offenders = labels.filter((text) => GENERIC_LABELS.includes(text));
    // Noscript fallbacks and the review sheet's own Delete are the only generic ones left.
    const allowed = ["save", "delete"];
    expect(offenders.filter((text) => !allowed.includes(text))).toEqual([]);
    expect(hostGuestPage).toContain("Delete message");
    expect(hostGuestPage).toContain("Create album");
    expect(hostPage).toContain("Revoke link");
    expect(hostPage).toContain("Save note");
    expect(guestPage).toContain("Save name");
  });
});
