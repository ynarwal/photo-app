import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

async function requestEmail(email: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email }),
  });
  const sent = JSON.parse(String(spy.mock.calls[0]![1]?.body));
  vi.restoreAllMocks();
  const code = sent.text.match(/code[^\d]*(\d{6})/)![1] as string;
  return { sent, code, link: sent.text.match(/https:\/\/\S+/)![0] as string };
}

function submitCode(email: string, code: string) {
  return exports.default.fetch(`${ORIGIN}/login/code`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, code }),
  });
}

it("puts a 6-digit code in the email text and html", async () => {
  const { sent, code } = await requestEmail("code-mail@example.com");
  expect(code).toMatch(/^\d{6}$/);
  expect(sent.html).toContain(code);
});

it("signs in with the right code and sets a session cookie", async () => {
  const { code } = await requestEmail("code-ok@example.com");
  const response = await submitCode(" Code-OK@example.com ", `${code.slice(0, 3)} ${code.slice(3)}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, next: "/host" });
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly");
  const host = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie: cookie.split(";")[0]! } });
  expect(await host.text()).toContain("code-ok@example.com");
});

it("works only once, and then the link is spent too", async () => {
  const { code, link } = await requestEmail("code-once@example.com");
  expect((await submitCode("code-once@example.com", code)).status).toBe(200);
  expect((await submitCode("code-once@example.com", code)).status).toBe(400);
  expect((await openSignInLink(link)).status).toBe(400);
});

it("rejects a wrong code and a code for another email", async () => {
  const { code } = await requestEmail("code-wrong@example.com");
  const wrong = code === "000000" ? "000001" : "000000";
  const response = await submitCode("code-wrong@example.com", wrong);
  expect(response.status).toBe(400);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(await response.json()).toMatchObject({ ok: false, message: expect.stringContaining("code didn’t work") });
  expect((await submitCode("someone-else@example.com", code)).status).toBe(400);
});

it("expires with the link after 15 minutes", async () => {
  const { code } = await requestEmail("code-expiry@example.com");
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 16 * 60 * 1000);
  expect((await submitCode("code-expiry@example.com", code)).status).toBe(400);
});

it("locks the code after 5 wrong guesses", async () => {
  const { code } = await requestEmail("code-guess@example.com");
  const wrong = code === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) await submitCode("code-guess@example.com", wrong);
  expect((await submitCode("code-guess@example.com", code)).status).toBe(400);
});

describe("on the full sign-in page", () => {
  const PAGE_ACCEPT = "text/html,application/xhtml+xml,*/*;q=0.8";

  async function requestFromPage(email: string, next?: string) {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const body = new URLSearchParams({ email });
    if (next) body.set("next", next);
    const response = await exports.default.fetch(`${ORIGIN}/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: PAGE_ACCEPT },
      body,
    });
    const sent = JSON.parse(String(vi.mocked(globalThis.fetch).mock.calls[0]![1]?.body));
    vi.restoreAllMocks();
    return { page: await response.text(), code: sent.text.match(/code[^\d]*(\d{6})/)![1] as string };
  }

  function submitFromPage(fields: Record<string, string>) {
    return exports.default.fetch(`${ORIGIN}/login/code`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: PAGE_ACCEPT },
      body: new URLSearchParams(fields),
    });
  }

  it("shows a code form after sending, carrying the email and the return page", async () => {
    const { page } = await requestFromPage("page-form@example.com", "/host/packs");
    expect(page).toContain("Check your email");
    expect(page).toContain('<form method="post" action="/login/code">');
    expect(page).toContain('<input type="hidden" name="email" value="page-form@example.com">');
    expect(page).toContain('<input type="hidden" name="next" value="/host/packs">');
    expect(page).toContain("Or type the 6-digit code from the email");
    expect(page).toContain('autocomplete="one-time-code"');
    expect(page).toContain(">Sign in with code</button>");
  });

  it("signs in with the code and goes to the return page", async () => {
    const { code } = await requestFromPage("page-ok@example.com", "/host/packs");
    const response = await submitFromPage({ email: "page-ok@example.com", code, next: "/host/packs" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/host/packs");
    const cookie = response.headers.get("set-cookie")!;
    const host = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie: cookie.split(";")[0]! } });
    expect(await host.text()).toContain("page-ok@example.com");
  });

  it("goes to /host when the return page isn't a host page", async () => {
    const { code } = await requestFromPage("page-bad-next@example.com");
    const response = await submitFromPage({ email: "page-bad-next@example.com", code, next: "//evil.example" });
    expect(response.headers.get("location")).toBe("/host");
  });

  it("shows a wrong code's error on the page and keeps the form", async () => {
    const { code } = await requestFromPage("page-wrong@example.com");
    const wrong = code === "000000" ? "000001" : "000000";
    const response = await submitFromPage({ email: "page-wrong@example.com", code: wrong });
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("set-cookie")).toBeNull();
    const page = await response.text();
    expect(page).toContain('role="alert">That code didn’t work. Check it, or ask for a new one.</p>');
    expect(page).toContain('aria-invalid="true"');
    expect(page).toContain('<input type="hidden" name="email" value="page-wrong@example.com">');
  });
});

it("returns the host to a host page passed as next, and only a host page", async () => {
  const { code } = await requestEmail("code-next@example.com");
  const body = new URLSearchParams({ email: "code-next@example.com", code, next: "/host/new" });
  const response = await exports.default.fetch(`${ORIGIN}/login/code`, { method: "POST", body });
  expect(await response.json()).toEqual({ ok: true, next: "/host/new" });

  const second = await requestEmail("code-next-bad@example.com");
  const badBody = new URLSearchParams({ email: "code-next-bad@example.com", code: second.code, next: "https://evil.example/host/new" });
  const bad = await exports.default.fetch(`${ORIGIN}/login/code`, { method: "POST", body: badBody });
  expect(await bad.json()).toEqual({ ok: true, next: "/host" });
});
