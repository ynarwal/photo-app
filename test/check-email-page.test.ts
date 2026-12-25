import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";
const PAGE_ACCEPT = "text/html,application/xhtml+xml,*/*;q=0.8";

afterEach(() => vi.restoreAllMocks());

let asked = 0;

async function ask(fields: Record<string, string>, emailStatus = 200) {
  const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: emailStatus }));
  const response = await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { accept: PAGE_ACCEPT, "cf-connecting-ip": `10.5.0.${asked++}` },
    body: new URLSearchParams(fields),
  });
  const emails = send.mock.calls.length;
  vi.restoreAllMocks();
  return { response, page: await response.text(), emails };
}

describe("the check-your-email page", () => {
  it("says where else to look and how long the email lasts", async () => {
    const { page } = await ask({ email: "help-line@example.com" });
    expect(page).toContain('<p class="sent-help">It can take a minute to arrive, so check your spam folder too. The link and the code last 15 minutes.</p>');
  });

  it("offers to send the email again, to the same address and return page", async () => {
    const { page } = await ask({ email: "again-offer@example.com", next: "/host/packs" });
    const form = page.slice(page.indexOf('<form method="post" action="/login">'));
    expect(form).toContain('<input type="hidden" name="email" value="again-offer@example.com"><input type="hidden" name="next" value="/host/packs">');
    expect(form).toContain('<button type="submit" name="again" value="1" class="secondary">Send it again</button>');
    expect(page).not.toContain("We sent it again.");
  });

  it("sends another email and says so", async () => {
    const { response, page, emails } = await ask({ email: "again-sent@example.com", next: "/host/packs", again: "1" });
    expect(response.status).toBe(200);
    expect(emails).toBe(1);
    expect(page).toContain("Check your email");
    expect(page).toContain('<p class="sent-note" role="status">We sent it again.</p>');
    expect(page).toContain('<input type="hidden" name="next" value="/host/packs">');
  });

  it("stays on the page and says to wait once the address has had 5 emails in the hour", async () => {
    for (let n = 0; n < 5; n++) await ask({ email: "again-limited@example.com" });
    const { response, page, emails } = await ask({ email: "again-limited@example.com", again: "1" });
    expect(response.status).toBe(429);
    expect(emails).toBe(0);
    expect(page).toContain("Check your email");
    expect(page).toContain('<p class="sent-to">again-limited@example.com</p>');
    expect(page).toContain('<p class="field-error" role="alert">Too many sign-in emails requested. Please wait an hour and try again.</p>');
    expect(page).toContain(">Sign in with code</button>");
  });

  it("stays on the page when the email can't be sent again", async () => {
    const { response, page } = await ask({ email: "again-failed@example.com", again: "1" }, 500);
    expect(response.status).toBe(502);
    expect(page).toContain("Check your email");
    expect(page).toContain('role="alert">We couldn’t send the email. Please try again.</p>');
  });
});

describe("a sign-in link that no longer works", () => {
  const open = (query: string) => exports.default.fetch(`${ORIGIN}/login/verify?${query}`);

  it("says a link works once for 15 minutes, and offers a new one", async () => {
    const response = await open("token=nobodys");
    const page = await response.text();
    expect(response.status).toBe(400);
    expect(page).toContain("This link is invalid, expired or already used. A link works once, for 15 minutes.");
    expect(page).toContain('<p><a href="/login">Send me a new link</a></p>');
  });

  it("keeps the page the host was going to", async () => {
    const page = await (await open(`token=nobodys&next=${encodeURIComponent("/host/packs?events=15&tier=guests_250")}`)).text();
    expect(page).toContain('<a href="/login?next=%2Fhost%2Fpacks%3Fevents%3D15%26tier%3Dguests_250">Send me a new link</a>');
  });

  it("keeps it when the button is pressed on a link used meanwhile", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/login/verify`, { method: "POST", body: new URLSearchParams({ token: "nobodys", next: "/host/new" }) });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('<a href="/login?next=%2Fhost%2Fnew">Send me a new link</a>');
  });

  it("drops a return page that isn't a host page", async () => {
    const page = await (await open(`token=nobodys&next=${encodeURIComponent("https://evil.example/")}`)).text();
    expect(page).toContain('<a href="/login">Send me a new link</a>');
  });
});
