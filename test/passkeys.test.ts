import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "../src/core/host-session";
import { runExpiry } from "../src/index";
import { newDevice, PRESENT_ONLY } from "./passkey-device";

const ORIGIN = "https://example.com";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)";
type Options = { challenge: string; rpId: string; userHandle: string; existing: string[]; email: string };
type Device = Awaited<ReturnType<typeof newDevice>>;

afterEach(() => vi.restoreAllMocks());

let ipCount = 0;
const newIp = () => `10.9.0.${++ipCount}`;

async function sessionFor(email: string): Promise<string> {
  const token = `passkey-session-${email}`;
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(token), email, Date.now() + 3600_000).run();
  return `session=${token}`;
}

function post(path: string, body: object = {}, cookie = "", ip = newIp(), origin = ORIGIN): Promise<Response> {
  return exports.default.fetch(origin + path, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": IPHONE, "cf-connecting-ip": ip, cookie },
    body: JSON.stringify(body),
    redirect: "manual",
  });
}

async function options(path: string, cookie = ""): Promise<Options> {
  const response = await post(`${path}/options`, {}, cookie);
  expect(response.status).toBe(200);
  return response.json();
}

async function addPasskey(email: string, device: Device): Promise<string> {
  const cookie = await sessionFor(email);
  const { challenge } = await options("/host/passkeys", cookie);
  expect(await (await post("/host/passkeys", await device.create({ challenge }), cookie)).json()).toEqual({ ok: true });
  return cookie;
}

async function signIn(device: Device, extra: object = {}, signing: object = {}): Promise<Response> {
  const { challenge } = await options("/login/passkey");
  return post("/login/passkey", { ...(await device.get({ challenge, ...signing })), ...extra });
}

async function expectRefused(response: Response, status = 400): Promise<void> {
  expect(response.status).toBe(status);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(await response.json()).toMatchObject({ ok: false });
}

const hostPage = async (cookie: string) => (await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } })).text();
const passkeyCount = async (email: string) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE email = ?").bind(email).first<{ n: number }>())!.n;

describe("signing in with a passkey", () => {
  it.each(["ES256", "RS256"] as const)("signs the host who added it in, with an %s key", async (algorithm) => {
    const email = `passkey-${algorithm.toLowerCase()}@example.com`;
    const device = await newDevice(algorithm);
    await addPasskey(email, device);

    const response = await signIn(device);

    expect(await response.json()).toEqual({ ok: true, next: "/host" });
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^session=[0-9a-f]+; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
    expect(await hostPage(cookie.split(";")[0]!)).toContain(`Signed in as ${email}`);
  });

  it("goes back to a host page, and nowhere else", async () => {
    const device = await newDevice();
    await addPasskey("passkey-next@example.com", device);
    expect(await (await signIn(device, { next: "/host/new" })).json()).toEqual({ ok: true, next: "/host/new" });
    expect(await (await signIn(device, { next: "https://evil.example" })).json()).toEqual({ ok: true, next: "/host" });
  });

  it("works once for each challenge", async () => {
    const device = await newDevice();
    await addPasskey("passkey-replay@example.com", device);
    const { challenge } = await options("/login/passkey");
    const answer = await device.get({ challenge });
    expect((await post("/login/passkey", answer)).status).toBe(200);
    await expectRefused(await post("/login/passkey", answer));
  });

  it("refuses a challenge after five minutes, one we never sent, and one asked for to add a passkey", async () => {
    const device = await newDevice();
    const cookie = await addPasskey("passkey-challenge@example.com", device);
    const { challenge } = await options("/login/passkey");
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 5 * 60_000 + 1000);
    await expectRefused(await post("/login/passkey", await device.get({ challenge })));
    clock.mockRestore();
    await expectRefused(await post("/login/passkey", await device.get({ challenge: "made-up" })));
    const adding = await options("/host/passkeys", cookie);
    await expectRefused(await post("/login/passkey", await device.get({ challenge: adding.challenge })));
  });

  it("refuses another site, a device that didn't check its owner, a changed signature and an unknown passkey", async () => {
    const device = await newDevice();
    await addPasskey("passkey-forged@example.com", device);
    const stranger = await newDevice();
    await expectRefused(await signIn(device, {}, { origin: "https://evil.example" }));
    await expectRefused(await signIn(device, {}, { rpId: "evil.example" }));
    await expectRefused(await signIn(device, {}, { flags: PRESENT_ONLY }));
    await expectRefused(await signIn(device, { signature: "MAYCAQECAQE" }));
    await expectRefused(await signIn(device, { signature: "AAAA" }));
    await expectRefused(await signIn(stranger));
    await expectRefused(await signIn(stranger, { credentialId: device.credentialId }));
    await expectRefused(await post("/login/passkey", {}));
  });

  it("limits each address to 30 waiting challenges, without using up its sign-in emails", async () => {
    const ip = newIp();
    for (let i = 0; i < 30; i++) expect((await post("/login/passkey/options", {}, "", ip)).status).toBe(200);
    await expectRefused(await post("/login/passkey/options", {}, "", ip), 429);
    await expectRefused(await post("/host/passkeys/options", {}, await sessionFor("passkey-limit@example.com"), ip), 429);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?").bind(ip).first()).toEqual({ n: 0 });
  });

  it("is not offered on the old address, where a passkey would be lost", async () => {
    const cookie = await sessionFor("passkey-old@example.com");
    for (const path of ["/login/passkey/options", "/login/passkey", "/host/passkeys/options", "/host/passkeys"]) {
      expect((await post(path, {}, cookie, newIp(), `https://${REDIRECT_DOMAIN}`)).status, path).toBe(404);
    }
  });
});

describe("adding a passkey", () => {
  it("lists it, and tells the next device about it under the same account", async () => {
    const email = "passkey-list@example.com";
    const before = await hostPage(await sessionFor(email));
    expect(before).toMatch(/<button[^>]*id="passkeys-open"[^>]*hidden/);
    const device = await newDevice();
    const cookie = await addPasskey(email, device);

    const page = await hostPage(cookie);
    expect(page).not.toMatch(/<button[^>]*id="passkeys-open"[^>]*hidden/);
    expect(page).toContain("<strong>iPhone</strong>");
    expect(page).toContain(`data-passkey="${device.credentialId}"`);
    const first = await options("/host/passkeys", cookie);
    const second = await options("/host/passkeys", cookie);
    expect(first).toMatchObject({ rpId: "example.com", email, existing: [device.credentialId] });
    expect(second.userHandle).toBe(first.userHandle);
    expect(atob(first.userHandle.replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("passkey-list");
  });

  it("needs a signed-in host", async () => {
    await expectRefused(await post("/host/passkeys/options"), 401);
    await expectRefused(await post("/host/passkeys", await (await newDevice()).create({ challenge: "x" })), 401);
  });

  it("refuses another host's challenge, a used one and a sign-in one", async () => {
    const email = "passkey-add@example.com";
    const cookie = await sessionFor(email);
    const device = await newDevice();
    const others = await options("/host/passkeys", await sessionFor("passkey-add-other@example.com"));
    await expectRefused(await post("/host/passkeys", await device.create({ challenge: others.challenge }), cookie));
    const forSignIn = await options("/login/passkey");
    await expectRefused(await post("/host/passkeys", await device.create({ challenge: forSignIn.challenge }), cookie));
    const { challenge } = await options("/host/passkeys", cookie);
    await expectRefused(await post("/host/passkeys", await device.create({ challenge, flags: PRESENT_ONLY }), cookie));
    await expectRefused(await post("/host/passkeys", await device.create({ challenge }), cookie));
    await expectRefused(await post("/host/passkeys", {}, cookie));
    expect(await passkeyCount(email)).toBe(0);
  });

  it("can't take over a passkey another host has", async () => {
    const device = await newDevice();
    await addPasskey("passkey-owner@example.com", device);
    const thief = await sessionFor("passkey-thief@example.com");
    const { challenge } = await options("/host/passkeys", thief);
    await expectRefused(await post("/host/passkeys", await device.create({ challenge }), thief));
    const cookie = (await signIn(device)).headers.get("set-cookie")!.split(";")[0]!;
    expect(await hostPage(cookie)).toContain("Signed in as passkey-owner@example.com");
  });
});

describe("removing a passkey", () => {
  const remove = (credentialId: string, cookie: string) =>
    exports.default.fetch(`${ORIGIN}/host/passkeys/remove`, { method: "POST", headers: { cookie }, body: new URLSearchParams({ passkey: credentialId }), redirect: "manual" });

  it("stops it signing in", async () => {
    const device = await newDevice();
    const cookie = await addPasskey("passkey-remove@example.com", device);
    const response = await remove(device.credentialId, cookie);
    expect([response.status, response.headers.get("location")]).toEqual([303, "/host"]);
    await expectRefused(await signIn(device));
  });

  it("leaves another host's alone", async () => {
    const device = await newDevice();
    await addPasskey("passkey-keep@example.com", device);
    await remove(device.credentialId, await sessionFor("passkey-remover@example.com"));
    await remove(device.credentialId, "");
    expect(await passkeyCount("passkey-keep@example.com")).toBe(1);
  });
});

it("offers a passkey on the sign-in page and in the sign-in pop-up, hidden until the browser says it has them", async () => {
  for (const path of ["/login", "/", "/pricing", "/demo"]) {
    const page = await (await exports.default.fetch(ORIGIN + path)).text();
    expect(page, path).toMatch(new RegExp(`<form class="passkey-sign-in" data-never-on="${REDIRECT_DOMAIN}" hidden>`));
    expect(page, path).toMatch(/<script type="module" src="\/assets\/passkey-sign-in\.[0-9a-f]+\.js"><\/script>/);
  }
});

it("forgets unused challenges overnight", async () => {
  const { challenge } = await options("/login/passkey");
  await runExpiry(env, Date.now() + 10 * 60_000);
  expect(await env.DB.prepare("SELECT 1 FROM passkey_challenges WHERE challenge = ?").bind(challenge).first()).toBeNull();
});
