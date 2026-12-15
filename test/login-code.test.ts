import { exports } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";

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
  expect(await response.json()).toEqual({ ok: true });
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly");
  const host = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie: cookie.split(";")[0]! } });
  expect(await host.text()).toContain("code-ok@example.com");
});

it("works only once, and then the link is spent too", async () => {
  const { code, link } = await requestEmail("code-once@example.com");
  expect((await submitCode("code-once@example.com", code)).status).toBe(200);
  expect((await submitCode("code-once@example.com", code)).status).toBe(400);
  expect((await exports.default.fetch(link, { redirect: "manual" })).status).toBe(400);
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
