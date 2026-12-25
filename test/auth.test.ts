import { textWithCss } from "./stylesheet";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

async function requestLink(email: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  const response = await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email }),
  });
  const call = spy.mock.calls[0];
  const sent = call ? JSON.parse(String(call[1]?.body)) : null;
  const link = sent?.text.match(/https:\/\/\S+/)?.[0] as string | undefined;
  return { response, spy, sent, link };
}

async function signIn(email: string) {
  const { link } = await requestLink(email);
  vi.restoreAllMocks();
  const response = await openSignInLink(link!);
  return response.headers.get("set-cookie")!.split(";")[0]!;
}

describe("login", () => {
  it("shows an email form", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/login`);
    expect(await response.text()).toContain('type="email"');
  });

  it("emails a link through Resend and says to check email", async () => {
    const { response, spy, sent } = await requestLink("Host@Example.com");

    expect(await response.text()).toContain("Check your email");
    expect(spy.mock.calls[0]![0]).toBe("https://api.resend.com/emails");
    expect(sent.to).toBe("host@example.com");
    expect(sent.from).toBe('"everyone.camera" <hello@example.test>');
  });

  it("names the product in the sign-in email's subject and sender, and its link still signs in", async () => {
    const { sent, link } = await requestLink("named@example.com");
    expect(sent.subject).toBe("Your everyone.camera sign-in code");
    expect(sent.from).toMatch(/^"everyone\.camera" </);
    expect(sent.text).toMatch(/Your sign-in code: \d{6}/);
    vi.restoreAllMocks();
    const response = await openSignInLink(link!);
    expect(response.headers.get("set-cookie")).toMatch(/^session=/);
  });

  describe("pop-up submit", () => {
    async function popupSubmit(email: string, sendStatus: number) {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: sendStatus }));
      const response = await exports.default.fetch(`${ORIGIN}/login`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({ email }),
      });
      return { response, spy };
    }

    it("answers JSON when the link is sent", async () => {
      const { response, spy } = await popupSubmit("pop@example.com", 200);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, message: "We sent you a sign-in link." });
      expect(spy).toHaveBeenCalledOnce();
    });

    it("answers JSON for an invalid email and sends nothing", async () => {
      const { response, spy } = await popupSubmit("nope", 200);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, message: "Please enter a valid email address." });
      expect(spy).not.toHaveBeenCalled();
    });

    it("answers JSON when the send fails", async () => {
      const { response } = await popupSubmit("pop@example.com", 500);
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ ok: false, message: "We couldn’t send the email. Please try again." });
    });
  });

  it("puts the sign-in pop-up on the landing page and the demo, keeping the /login links", async () => {
    const landing = await textWithCss(await exports.default.fetch(`${ORIGIN}/`));
    expect(landing).toContain('id="signin-sheet"');
    expect(landing).toContain('id="signin-resend"');
    expect(landing).toContain('<a class="cta" href="/login?next=/host/new">Create an event</a>');
    const demo = await textWithCss(await exports.default.fetch(`${ORIGIN}/demo`));
    expect(demo).toContain('id="signin-sheet"');
    expect(demo).toContain('href="/login"');
  });

  it("styles the check-email page and links back to sign-in", async () => {
    const { response } = await requestLink("styled@example.com");
    const page = await textWithCss(response);
    expect(page).toContain("<style>");
    expect(page).toContain('<form method="post" action="/login"><input type="hidden" name="email" value="styled@example.com">');
    expect(page).toContain(">Use a different email</button>");
  });

  it("stores only a hash of the token", async () => {
    const { link } = await requestLink("a@example.com");
    const token = new URL(link!).searchParams.get("token")!;
    const rows = await env.DB.prepare("SELECT token_hash FROM login_tokens").all<{ token_hash: string }>();

    expect(rows.results.length).toBeGreaterThan(0);
    expect(rows.results.some((r) => r.token_hash === token)).toBe(false);
  });

  it("starts a session with a safe cookie and lands on /host", async () => {
    const { link } = await requestLink("a@example.com");
    vi.restoreAllMocks();
    const response = await openSignInLink(link!);
    const cookie = response.headers.get("set-cookie")!;

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/host");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("works only once", async () => {
    const { link } = await requestLink("a@example.com");
    vi.restoreAllMocks();
    await openSignInLink(link!);
    const second = await openSignInLink(link!);

    expect(second.status).toBe(400);
    expect(second.headers.get("set-cookie")).toBeNull();
  });

  it("survives a mail scanner opening the link before the host does", async () => {
    const { link } = await requestLink("scanned@example.com");
    vi.restoreAllMocks();
    for (const method of ["HEAD", "GET", "GET"]) {
      const scan = await exports.default.fetch(link!, { method, redirect: "manual" });
      expect(scan.status).toBe(200);
      expect(scan.headers.get("set-cookie")).toBeNull();
    }
    const signedIn = await openSignInLink(link!);
    expect(signedIn.headers.get("location")).toBe("/host");
    expect(signedIn.headers.get("set-cookie")).toMatch(/^session=/);
  });

  it("refuses a second press of the button on a page that was already open", async () => {
    const { link } = await requestLink("twice@example.com");
    vi.restoreAllMocks();
    const token = new URL(link!).searchParams.get("token")!;
    const press = () => exports.default.fetch(`${ORIGIN}/login/verify`, { method: "POST", body: new URLSearchParams({ token }), redirect: "manual" });
    expect((await press()).status).toBe(302);
    const second = await press();
    expect(second.status).toBe(400);
    expect(second.headers.get("set-cookie")).toBeNull();
  });

  it("expires after 15 minutes", async () => {
    const { link } = await requestLink("a@example.com");
    vi.restoreAllMocks();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 16 * 60 * 1000);
    const response = await openSignInLink(link!);

    expect(response.status).toBe(400);
  });

  it("returns the host to the upgrade link they came from after signing in", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await exports.default.fetch(`${ORIGIN}/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "next@example.com", next: "/host/events/42/upgrade" }),
    });
    const sent = JSON.parse(String(spy.mock.calls[0]![1]?.body));
    const link = sent.text.match(/https:\/\/\S+/)?.[0] as string;
    vi.restoreAllMocks();
    const response = await openSignInLink(link);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/host/events/42/upgrade");
  });

  it("sends a visitor who pressed Create to the new event form after signing in", async () => {
    const page = await (await exports.default.fetch(`${ORIGIN}/login?next=%2Fhost%2Fnew`)).text();
    expect(page).toContain('<input type="hidden" name="next" value="/host/new">');
    expect(page).toContain("<h1>Create your event</h1>");
    expect(page).toContain("We’ll email you a link to carry on.");
    expect(page).toContain("There’s no password to make up.");
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await exports.default.fetch(`${ORIGIN}/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "create@example.com", next: "/host/new" }),
    });
    const link = JSON.parse(String(spy.mock.calls[0]![1]?.body)).text.match(/https:\/\/\S+/)?.[0] as string;
    vi.restoreAllMocks();
    const response = await openSignInLink(link);
    expect(response.headers.get("location")).toBe("/host/new");
  });

  it("sends a host who is already signed in straight to the page they asked for", async () => {
    const cookie = await signIn("already@example.com");
    const visit = async (path: string) => {
      const response = await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });
      return [response.status, response.headers.get("location")];
    };
    expect(await visit("/login")).toEqual([302, `${ORIGIN}/host`]);
    expect(await visit("/login?next=/host/new")).toEqual([302, `${ORIGIN}/host/new`]);
    expect(await visit("/login?next=https://evil.example/")).toEqual([302, `${ORIGIN}/host`]);
    const signedOut = await exports.default.fetch(`${ORIGIN}/login`, { headers: { cookie: "session=gone" } });
    expect(await signedOut.text()).toContain("<h1>Sign in to your photos</h1>");
  });

  it("opens the sign-in pop-up from Create links with the new event form as the return page", async () => {
    const landing = await (await exports.default.fetch(`${ORIGIN}/`)).text();
    expect(landing).toContain('<a href="/login">Sign in</a>');
    expect(landing.match(/href="\/login\?next=\/host\/new"/g)).toHaveLength(4);
    expect(landing).toContain('<input type="hidden" name="next">');
    expect(landing).toContain(`e.target.closest('a[href="/login"], a[href^="/login?"]')`);
    expect(landing).toContain('nextInput.value = new URL(link.href).searchParams.get("next") ?? "";');
    expect(landing).toContain('body.set("next", nextInput.value);');
    expect(landing).toContain("location.href = reply.next;");
  });

  it("ignores a return path that isn't a host upgrade link", async () => {
    for (const next of ["https://evil.example/host/events/1/upgrade", "//evil.example", "/host/events/1/upgrade/../../x", "/e/abc"]) {
      const page = await (await exports.default.fetch(`${ORIGIN}/login?next=${encodeURIComponent(next)}`)).text();
      expect(page, next).not.toContain('name="next"');
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
      await exports.default.fetch(`${ORIGIN}/login`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email: "next-bad@example.com", next }),
      });
      const link = JSON.parse(String(spy.mock.calls[0]![1]?.body)).text.match(/https:\/\/\S+/)?.[0] as string;
      vi.restoreAllMocks();
      expect(link, next).not.toContain("next=");
      const response = await openSignInLink(`${link}&next=${encodeURIComponent(next)}`);
      expect(response.headers.get("location"), next).toBe("/host");
    }
  });

  it("rejects an unknown token", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/login/verify?token=nope`, { redirect: "manual" });
    expect(response.status).toBe(400);
  });

  it("rejects an invalid email without sending", async () => {
    const { response, spy } = await requestLink("not-an-email");

    expect(response.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers a browser form post with a page, not JSON", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/login`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
      body: new URLSearchParams({ email: "not-an-email" }),
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("text/html");
  });

  it("ignores spaces around the email", async () => {
    const { response, sent } = await requestLink("  padded@example.com ");

    expect(response.status).toBe(200);
    expect(sent.to).toBe("padded@example.com");
  });
});

describe("/host", () => {
  it("redirects to /login without a session", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/host`, { redirect: "manual" });

    expect(response.status).toBe(302);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });

  it("shows the signed-in email and signs out", async () => {
    const cookie = await signIn("me@example.com");
    const page = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie } });
    const body = await page.text();

    expect(body).toContain('<p class="who" title="Signed in as me@example.com">me@example.com</p>');
    expect(body).toContain("Sign out");

    const out = await exports.default.fetch(`${ORIGIN}/logout`, { method: "POST", headers: { cookie }, redirect: "manual" });
    expect(out.status).toBe(302);
    expect(out.headers.get("location")).toBe("/login");
    expect(out.headers.get("set-cookie")).toMatch(/^session=; .*Max-Age=0;/);
    const after = await exports.default.fetch(`${ORIGIN}/host`, { headers: { cookie }, redirect: "manual" });
    expect(after.status).toBe(302);
  });
});
