import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { buildSeed } from "../scripts/seed-data";
import { openSignInLink } from "./open-sign-in-link";

const LOGIN_TOKEN = "ab".repeat(32);

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function applySeed() {
  const seed = buildSeed(Date.now(), await hash(LOGIN_TOKEN));
  await env.DB.batch(seed.sql.split("\n").map((line) => env.DB.prepare(line)));
  return seed;
}

it("seeds events whose guest pages show their photos, and runs twice without clashing", async () => {
  await applySeed();
  const seed = await applySeed();
  const wedding = seed.events[0]!;
  const html = await (await exports.default.fetch(`https://example.com${wedding.guestPath}`)).text();
  const thumbs = new Set(html.match(/\/e\/(?!demo\/)[^/"]+\/photos\/[0-9a-f-]{36}\/thumb/g));
  expect(thumbs.size).toBe(seed.photos.filter((p) => p.key.startsWith("events/9001/")).length);
  for (const event of seed.events) {
    const res = await exports.default.fetch(`https://example.com${event.guestPath}`);
    expect(res.status, event.name).toBe(200);
  }
});

it("gives a one-use host login link for the seeded host", async () => {
  await applySeed();
  const res = await openSignInLink(`https://example.com/login/verify?token=${LOGIN_TOKEN}`);
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe("/host");
});
