import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runHostSummaries } from "../src/index";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const DAY = 24 * 60 * 60 * 1000;
const ORIGIN = "https://example.com";
const HOST = "summary-count@example.com";
const EVENT_DATE = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
const MORNING_AFTER = Date.parse(EVENT_DATE) + 1.5 * DAY;

type Mail = { subject: string; text: string };

let mails: Mail[];
beforeEach(() => {
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    mails.push(JSON.parse(String(init!.body)) as Mail);
    return new Response("{}");
  });
});
afterEach(() => vi.restoreAllMocks());

async function makeEvent(): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", "");
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', ?, ?, ?, 'free')").bind(HOST, EVENT_DATE, token, Date.now()).run();
  return token;
}

async function hostCookie(token: string): Promise<string> {
  const session = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + DAY).run();
  return `session=${session}; guest_name=Host; guest_id_${token}=${crypto.randomUUID()}`;
}

const guestCookie = async (token: string, name: string) => `guest_name=${name}; ${await signedGuestCookie(token, crypto.randomUUID())}`;

let size = 10;
async function addPhoto(token: string, cookie: string): Promise<void> {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", ++size)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  expect((await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } })).status).toBe(201);
}

it("leaves the host out of the guests in the morning-after email", async () => {
  const token = await makeEvent();
  for (const cookie of [await hostCookie(token), await guestCookie(token, "Ann"), await guestCookie(token, "Bob")]) await addPhoto(token, cookie);
  mails = [];
  await runHostSummaries(env, MORNING_AFTER);
  expect(mails).toHaveLength(1);
  expect(mails[0]!.subject).toBe("3 photos from 2 guests at Party");
  expect(mails[0]!.text).toContain("3 photos came in from 2 guests");
});

it("doesn't mention guests when only the host added photos", async () => {
  const token = await makeEvent();
  await addPhoto(token, await hostCookie(token));
  mails = [];
  await runHostSummaries(env, MORNING_AFTER);
  expect(mails).toHaveLength(1);
  expect(mails[0]!.subject).toBe("1 photo at Party");
  expect(mails[0]!.text).toContain('1 photo came in at "Party"');
});
