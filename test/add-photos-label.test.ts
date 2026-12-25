import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const ANN = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

async function addEvent(token: string, justMe = 0): Promise<void> {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, just_me) VALUES (?, ?, ?, ?, ?, ?)")
    .bind("h@example.com", "Party", "2026-06-01", token, Date.now(), justMe)
    .run();
}

async function cookieOf(token: string, name: string, guestId: string): Promise<string> {
  return `guest_name=${name}; ${await signedGuestCookie(token, guestId)}`;
}

async function addButton(path: string, cookie = ""): Promise<string> {
  const html = await (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).text();
  return /<button type="button" id="add"[\s\S]*?<\/button>/.exec(html)![0];
}

it("keeps the words Add photos with the + for every guest, before and after their first photo", async () => {
  const token = "d".repeat(32);
  await addEvent(token);
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", [1, 0, 0, 0, 0, 0, 0])], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 3)], "a.jpg", { type: "image/jpeg" }));
  const uploaded = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: await cookieOf(token, "Ann", ANN) } });
  expect(uploaded.ok).toBe(true);

  for (const cookie of ["", await cookieOf(token, "Ann", ANN), await cookieOf(token, "Bob", BOB)]) {
    const button = await addButton(`/e/${token}`, cookie);
    expect(button).toContain('<span class="add-label">Add photos</span>');
    expect(button).toMatch(/^<button type="button" id="add" aria-label="Add photos( or videos)?">/);
  }
});

it("has the visible words in the button's spoken name, on real and sample events", async () => {
  const token = "c".repeat(32);
  await addEvent(token);
  for (const path of [`/e/${token}`, "/demo"]) {
    const button = await addButton(path);
    const words = /class="add-label">([^<]*)</.exec(button)![1]!;
    expect(/aria-label="([^"]*)"/.exec(button)![1]).toContain(words);
  }
});

it("hides the words along with the button when only the host adds photos", async () => {
  const token = "e".repeat(32);
  await addEvent(token, 1);
  const button = await addButton(`/e/${token}`);
  expect(button).toMatch(/^<button[^>]* hidden(="")?>/);
  expect(button).toContain('class="add-label"');
});
