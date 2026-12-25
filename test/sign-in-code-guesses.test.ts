import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

// Each email is asked for from a new address, so the limit on emails per address stays out of the way.
let asked = 0;

async function askForEmail(email: string, cookie = "") {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  const headers = { cookie, "cf-connecting-ip": `10.4.0.${asked++}` };
  const response = await exports.default.fetch(`${ORIGIN}/login`, { method: "POST", body: new URLSearchParams({ email }), headers });
  const text = String(JSON.parse(String(spy.mock.calls[0]![1]?.body)).text);
  vi.restoreAllMocks();
  const setCookie = response.headers.get("set-cookie") ?? "";
  return { code: /code[^\d]*(\d{6})/.exec(text)![1]!, link: /https:\/\/\S+/.exec(text)![0], setCookie, browser: setCookie.split(";")[0]! };
}

function guess(email: string, code: string, from: { cookie?: string; ip: string }) {
  return exports.default.fetch(`${ORIGIN}/login/code`, {
    method: "POST",
    body: new URLSearchParams({ email, code }),
    headers: { cookie: from.cookie ?? "", "cf-connecting-ip": from.ip },
  });
}

const wrongFor = (code: string) => (code === "000000" ? "000001" : "000000");

it("gives the browser that asks a cookie scripts can't read, sent only to the sign-in pages", async () => {
  const { setCookie } = await askForEmail("bound-cookie@example.com");
  expect(setCookie).toMatch(/^sign_in_browser=[0-9a-f]{64}; Path=\/login; Max-Age=900; HttpOnly; Secure; SameSite=Lax$/);
});

it("stores only a hash of that cookie", async () => {
  const { browser } = await askForEmail("bound-hash@example.com");
  const row = await env.DB.prepare("SELECT browser_hash FROM login_tokens WHERE email = 'bound-hash@example.com'").first<{ browser_hash: string }>();
  expect(row!.browser_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(browser).not.toContain(row!.browser_hash);
});

it("refuses the right code from a browser that didn't ask for it", async () => {
  const { code, browser } = await askForEmail("bound-other@example.com");
  expect((await guess("bound-other@example.com", code, { ip: "10.3.0.1" })).status).toBe(400);
  expect((await guess("bound-other@example.com", code, { ip: "10.3.0.2", cookie: `sign_in_browser=${"cd".repeat(32)}` })).status).toBe(400);
  expect((await guess("bound-other@example.com", code, { ip: "10.3.0.3", cookie: browser })).status).toBe(200);
});

it("doesn't let another browser's wrong guesses lock the host's code", async () => {
  const { code, browser } = await askForEmail("bound-lock@example.com");
  for (let n = 0; n < 6; n++) await guess("bound-lock@example.com", wrongFor(code), { ip: `10.3.1.${n}` });
  expect((await guess("bound-lock@example.com", code, { ip: "10.3.1.9", cookie: browser })).status).toBe(200);
});

it("still signs in with the emailed link on a device that never asked", async () => {
  const { link } = await askForEmail("bound-link@example.com");
  const response = await openSignInLink(link);
  expect(response.status).toBe(302);
  expect(response.headers.get("set-cookie")).toContain("session=");
});

it("keeps the same cookie when the host asks again, so the first email's code still works", async () => {
  const first = await askForEmail("bound-again@example.com");
  const second = await askForEmail("bound-again@example.com", first.browser);
  expect(second.browser).toBe(first.browser);
  expect((await guess("bound-again@example.com", first.code, { ip: "10.3.2.1", cookie: second.browser })).status).toBe(200);
});

it("replaces a cookie it didn't write", async () => {
  const { browser } = await askForEmail("bound-forged@example.com", "sign_in_browser=short");
  expect(browser).toMatch(/^sign_in_browser=[0-9a-f]{64}$/);
});

it("stops an address after 10 wrong codes, whoever's code it tries next, and says so", async () => {
  const from = { ip: "10.3.3.1" };
  for (let n = 0; n < 10; n++) {
    expect((await guess(`bound-victim-${n}@example.com`, "123456", from)).status).toBe(400);
  }
  const { code, browser } = await askForEmail("bound-limited@example.com");
  const limited = await guess("bound-limited@example.com", code, { ...from, cookie: browser });
  expect(limited.status).toBe(429);
  expect(limited.headers.get("set-cookie")).toBeNull();
  expect(await limited.json()).toEqual({ ok: false, message: "Too many wrong codes. Wait 15 minutes, or use the link in the email." });

  expect((await guess("bound-limited@example.com", code, { ip: "10.3.3.2", cookie: browser })).status).toBe(200);
});

it("shows that limit on the full page too", async () => {
  const from = { ip: "10.3.4.1" };
  for (let n = 0; n < 10; n++) await guess("bound-page@example.com", "123456", from);
  const response = await exports.default.fetch(`${ORIGIN}/login/code`, {
    method: "POST",
    body: new URLSearchParams({ email: "bound-page@example.com", code: "123456" }),
    headers: { accept: "text/html", "cf-connecting-ip": from.ip },
  });
  expect(response.status).toBe(429);
  expect(await response.text()).toContain('role="alert">Too many wrong codes. Wait 15 minutes, or use the link in the email.</p>');
});

it("doesn't count right codes toward that limit", async () => {
  const from = { ip: "10.3.5.1" };
  for (let n = 0; n < 12; n++) {
    const { code, browser } = await askForEmail(`bound-right-${n}@example.com`);
    expect((await guess(`bound-right-${n}@example.com`, code, { ...from, cookie: browser })).status).toBe(200);
  }
});

it("lets the address try again after 15 minutes", async () => {
  const from = { ip: "10.3.6.1" };
  for (let n = 0; n < 10; n++) await guess("bound-wait@example.com", "123456", from);
  expect((await guess("bound-wait@example.com", "123456", from)).status).toBe(429);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 16 * 60 * 1000);
  expect((await guess("bound-wait@example.com", "123456", from)).status).toBe(400);
});

it("the daily job prunes wrong codes older than an hour", async () => {
  const now = Date.now();
  await env.DB.prepare("DELETE FROM login_code_attempts").run();
  await env.DB.prepare("INSERT INTO login_code_attempts (ip, attempted_at) VALUES ('10.3.7.1', ?), ('10.3.7.1', ?)").bind(now - 2 * 60 * 60 * 1000, now - 1000).run();
  await runExpiry(env, now);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM login_code_attempts").first("n")).toBe(1);
});
