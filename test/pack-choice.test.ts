import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashToken } from "../src/core/host-session";

const ORIGIN = "https://example.com";
const CHOICE = "/host/packs?events=15&tier=guests_500";
const HOST = "session=pack-choice-session";

afterEach(() => vi.restoreAllMocks());

function visit(path: string, cookie = "") {
  return exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual", headers: { cookie } });
}

function post(path: string, fields: Record<string, string>, cookie = "") {
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", body: new URLSearchParams(fields), headers: { cookie } });
}

async function pageAs(host: string, path: string) {
  return (await visit(path, host)).text();
}

async function signIn() {
  await env.DB.prepare("INSERT OR REPLACE INTO sessions (token_hash, email, expires_at) VALUES (?, 'choice@example.com', ?)").bind(await hashToken("pack-choice-session"), Date.now() + 60_000).run();
  return HOST;
}

async function askToSignIn(email: string, next: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  const asked = await post("/login", { email, next });
  const browser = asked.headers.get("set-cookie")!.split(";")[0]!;
  const text = String(JSON.parse(String(spy.mock.calls[0]![1]?.body)).text);
  vi.restoreAllMocks();
  return { code: /code[^\d]*(\d{6})/.exec(text)![1]!, link: new URL(/https:\/\/\S+/.exec(text)![0]), browser };
}

function picked(page: string, name: string) {
  return new RegExp(`name="${name}" value="([^"]+)" checked`).exec(page)?.[1];
}

describe("picking a pack before signing in", () => {
  it("asks for a sign-in and names the pack picked in where to go next", async () => {
    const res = await visit(CHOICE);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?next=${encodeURIComponent(CHOICE)}`);
    const login = await (await visit(`/login?next=${encodeURIComponent(CHOICE)}`)).text();
    expect(login).toContain('name="next" value="/host/packs?events=15&#38;tier=guests_500"');
    expect(login).toContain("Sign in to buy your event pack. We’ll email you a link, and keep what you picked.");
  });

  it("keeps the pack through the email link and through the code", async () => {
    const byLink = await askToSignIn("choice-link@example.com", CHOICE);
    expect(byLink.link.searchParams.get("next")).toBe(CHOICE);
    const opened = await post("/login/verify", { token: byLink.link.searchParams.get("token")!, next: byLink.link.searchParams.get("next")! });
    expect(opened.headers.get("location")).toBe(CHOICE);

    const byCode = await askToSignIn("choice-code@example.com", CHOICE);
    const response = await post("/login/code", { email: "choice-code@example.com", code: byCode.code, next: CHOICE }, byCode.browser);
    expect(await response.json()).toEqual({ ok: true, next: CHOICE });
  });

  it("shows the packs page with that pack picked, ready to buy", async () => {
    const page = await pageAs(await signIn(), CHOICE);
    expect(picked(page, "events")).toBe("15");
    expect(picked(page, "tier")).toBe("guests_500");
    expect(page).toContain('<output for="pack-count">15</output>');
    expect(page).toContain('data-from="10" data-percent="45" aria-pressed="true"');
    expect(page).toContain('<form method="post" action="/host/packs" class="picker">');
  });

  it("starts from the usual pack when the address names one we don't sell", async () => {
    const host = await signIn();
    for (const query of ["?events=11&tier=guests_500", "?events=15&tier=guests_100", "?events=15&tier=guests_10", "?events=15", ""]) {
      const page = await pageAs(host, `/host/packs${query}`);
      expect([picked(page, "events"), picked(page, "tier")], query).toEqual(["5", "guests_500"]);
      const signedOut = await visit(`/host/packs${query}`);
      expect(signedOut.headers.get("location"), query).toBe(`${ORIGIN}/login?next=${encodeURIComponent("/host/packs")}`);
    }
  });

  it("lets nothing else into the address it goes back to", async () => {
    for (const next of ["/host/packs?events=15&tier=guests_500&to=https://evil.example", "/host/packs?to=//evil.example", "/host/packs?events=15&tier=guests_500//evil.example", "https://evil.example/host/packs?events=15&tier=guests_500", "//evil.example/host/packs"]) {
      const login = await (await visit(`/login?next=${encodeURIComponent(next)}`)).text();
      expect(login, next).not.toContain("evil.example");
      expect((await visit(`/login?next=${encodeURIComponent(next)}`, await signIn())).headers.get("location"), next).toBe(`${ORIGIN}/host`);
    }
  });
});
