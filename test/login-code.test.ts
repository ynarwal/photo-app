import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

// Each test is its own browser at its own address: it keeps the cookie the sign-in email was asked with.
let tests = 0;
let browser: Record<string, string> = {};
beforeEach(() => {
  tests += 1;
  browser = { "cf-connecting-ip": `10.1.0.${tests}` };
});

function keepBrowserCookie(response: Response) {
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (cookie) browser = { ...browser, cookie };
}

async function requestEmail(email: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  const response = await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...browser },
    body: new URLSearchParams({ email }),
  });
  keepBrowserCookie(response);
  const sent = JSON.parse(String(spy.mock.calls[0]![1]?.body));
  vi.restoreAllMocks();
  const code = sent.text.match(/code[^\d]*(\d{6})/)![1] as string;
  return { sent, code, link: sent.text.match(/https:\/\/\S+/)![0] as string };
}

function submitCode(email: string, code: string) {
  return exports.default.fetch(`${ORIGIN}/login/code`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...browser },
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
      headers: { "content-type": "application/x-www-form-urlencoded", accept: PAGE_ACCEPT, ...browser },
      body,
    });
    keepBrowserCookie(response.clone());
    const sent = JSON.parse(String(vi.mocked(globalThis.fetch).mock.calls[0]![1]?.body));
    vi.restoreAllMocks();
    return { page: await response.text(), code: sent.text.match(/code[^\d]*(\d{6})/)![1] as string };
  }

  function submitFromPage(fields: Record<string, string>) {
    return exports.default.fetch(`${ORIGIN}/login/code`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: PAGE_ACCEPT, ...browser },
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

  it("shows the address the link went to, as text and never in a link", async () => {
    const { page } = await requestFromPage("Margaret@Gmial.com", "/host/packs");
    expect(page).toContain('<p class="sent-to">margaret@gmial.com</p>');
    const addresses = [...page.matchAll(/(?:href|src|action)="([^"]*)"/g)].map((match) => match[1]);
    expect(addresses.length).toBeGreaterThan(3);
    expect(addresses.filter((address) => /margaret|gmial|%40/i.test(address ?? ""))).toEqual([]);
  });

  it("shows markup in the address as plain text", async () => {
    const { page } = await requestFromPage('"><img/src=x>@example.com');
    expect(page).toContain('<p class="sent-to">&#34;&#62;&#60;img/src=x&#62;@example.com</p>');
    expect(page).not.toContain("<img/src=x>");
  });

  it("looks the same whether or not the address has an event", async () => {
    await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Party', '2026-08-01', ?, ?)")
      .bind("known-host@example.com", "9d".repeat(16), Date.now())
      .run();
    const known = await requestFromPage("known-host@example.com");
    const unknown = await requestFromPage("nobody-yet@example.com");
    expect(unknown.page.replaceAll("nobody-yet@example.com", "x")).toBe(known.page.replaceAll("known-host@example.com", "x"));
  });

  describe("when no email is sent", () => {
    const ask = (email: string, next: string, sendStatus = 200) => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: sendStatus }));
      return exports.default.fetch(`${ORIGIN}/login`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: PAGE_ACCEPT, "cf-connecting-ip": `10.7.0.${email.length}` },
        body: new URLSearchParams({ email, next }),
      });
    };
    const emailField = (page: string) => /<input type="email"[^>]*>/.exec(page)?.[0] ?? "";

    for (const next of ["/host/packs", "/host/new"]) {
      it(`shows the form for ${next} again with a wrong address in it and the error beside it`, async () => {
        const response = await ask("margaret@nowhere", next);
        const page = await response.text();
        expect(response.status).toBe(400);
        for (const part of ['value="margaret@nowhere"', "autofocus", 'aria-invalid="true"', 'aria-describedby="email-error"']) expect(emailField(page)).toContain(part);
        expect(page).toMatch(/<p id="email-error" class="field-error" role="alert">\s*Please enter a valid email address\.\s*<\/p>/);
        expect(page).toContain(`name="next" value="${next}"`);
        expect(page).toContain("Email me a sign-in link");
      });

      it(`keeps the address in the form for ${next} when the email can't be sent`, async () => {
        const response = await ask("unsent@example.com", next, 500);
        const page = await response.text();
        expect(response.status).toBe(502);
        expect(emailField(page)).toContain('value="unsent@example.com"');
        expect(emailField(page)).toContain('aria-describedby="email-error"');
        expect(emailField(page)).not.toContain("aria-invalid");
        expect(page).toContain("We couldn’t send the email. Please try again.");
      });
    }

    it("shows markup in the address as plain text", async () => {
      expect(emailField(await (await ask('"><script>alert(1)</script>', "/host/packs")).text())).toContain('value="&#34;&#62;&#60;script&#62;alert(1)&#60;/script&#62;"');
    });

    it("gives the same answer whether or not the address has an event", async () => {
      await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('has-event@example.com', 'Party', '2026-08-01', ?, ?)").bind("8c".repeat(16), Date.now()).run();
      const answers = async (email: string) => {
        const unsent = await ask(email, "/host/packs", 500);
        for (let sent = 1; sent < 5; sent++) await ask(email, "/host/packs", 500);
        const limited = await ask(email, "/host/packs");
        const pages = [await unsent.text(), await limited.text()].map((page) => page.replaceAll(email, "x"));
        return { statuses: [unsent.status, limited.status], pages };
      };
      const known = await answers("has-event@example.com");
      expect(known.statuses).toEqual([502, 429]);
      expect(known.pages[1]).toContain('value="x"');
      expect(await answers("no-event-yet@example.com")).toEqual(known);
    });
  });

  it("goes back to the form with the address filled in, sending nothing and keeping the return page", async () => {
    const send = vi.spyOn(globalThis, "fetch");
    const response = await exports.default.fetch(`${ORIGIN}/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: PAGE_ACCEPT },
      body: new URLSearchParams({ email: 'margaret"@gmial.com', next: "/host/packs", correct: "1" }),
    });
    const page = await response.text();
    expect(response.status).toBe(200);
    expect(page).toContain('value="margaret&#34;@gmial.com" autofocus');
    expect(page).toContain('<input type="hidden" name="next" value="/host/packs">');
    expect(page).toContain(">Email me a sign-in link</button>");
    expect(send).not.toHaveBeenCalled();
    const tokens = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email LIKE 'margaret\"%'").first<{ n: number }>();
    expect(tokens?.n).toBe(0);
    vi.restoreAllMocks();
  });

  it("leaves the address empty on the first visit", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/login`)).text();
    expect(page).toContain('name="email" autocapitalize="off" required autocomplete="email">');
  });

  it("asks for a real address when the code form arrives without one", async () => {
    const response = await submitFromPage({ email: "<b>nobody", code: "123456" });
    const page = await response.text();
    expect(response.status).toBe(400);
    expect(page).toContain("Please enter a valid email address.");
    expect(page).not.toContain("Check your email");
    expect(page).not.toContain("nobody");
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
  const response = await exports.default.fetch(`${ORIGIN}/login/code`, { method: "POST", body, headers: browser });
  expect(await response.json()).toEqual({ ok: true, next: "/host/new" });

  const second = await requestEmail("code-next-bad@example.com");
  const badBody = new URLSearchParams({ email: "code-next-bad@example.com", code: second.code, next: "https://evil.example/host/new" });
  const bad = await exports.default.fetch(`${ORIGIN}/login/code`, { method: "POST", body: badBody, headers: browser });
  expect(await bad.json()).toEqual({ ok: true, next: "/host" });
});
