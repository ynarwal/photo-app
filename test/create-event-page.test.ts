import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eventNameOnSign } from "../src/features/auth/client/_create-event";
import { EVENT_NAME_MAX } from "../src/features/host-home";
import { FREE_LIMIT } from "../src/features/plans";
import { LONG_NAME_CHARS } from "../src/features/print-kit";

const ORIGIN = "https://example.com";

async function open(path = "/login?next=/host/new"): Promise<string> {
  return (await exports.default.fetch(`${ORIGIN}${path}`)).text();
}

async function correct(email: string, next: string): Promise<string> {
  const body = new URLSearchParams({ email, next, correct: "1" });
  return (await exports.default.fetch(`${ORIGIN}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body })).text();
}

describe("the Create your event page", () => {
  it("shows a sign with a code that opens the sample event, and says what it costs from the free limit", async () => {
    const page = await open();
    expect(page).toContain("<h1>Create your event</h1>");
    expect(page).toMatch(/<div class="sign"><b>Your event<\/b><div class="sign-code"><svg/);
    expect(page).toContain(`<p class="small">Free for up to ${FREE_LIMIT} guests. There’s no password to make up.</p>`);
  });

  it("posts only the email and where to go next, never the name", async () => {
    const page = await open();
    const form = page.slice(page.indexOf('<form method="post" action="/login">'), page.indexOf("</form>"));
    expect([...form.matchAll(/ name="([^"]+)"/g)].map((match) => match[1])).toEqual(["next", "email"]);
    expect(form).toContain('<input type="hidden" name="next" value="/host/new">');
    expect(form).toMatch(/<input type="email" name="email"[^>]* required>/);
    expect(form).toContain(`maxlength="${EVENT_NAME_MAX}"`);
  });

  it("asks only for the email until its script runs", async () => {
    const page = await open();
    expect(page).toMatch(/<label data-needs-script[^>]*? hidden[^>]*>\s*What’s it called\?/);
    expect(page).toMatch(/<span data-needs-script[^>]*? hidden[^>]*>\s*See your name on the sign/);
    expect(page).toContain("<noscript>Type your email. </noscript>");
    expect(page).toMatch(/data-nearby-script="\/assets\/create-event\.[0-9a-f]{16}\.js"/);
  });

  it("gives a mistyped email back to correct, escaped and focused", async () => {
    const page = await correct('a"<b>@example.com', "/host/new");
    expect(page).toContain("<h1>Create your event</h1>");
    expect(page).toMatch(/<input type="email" name="email" value="a&#34;&#60;b&#62;@example\.com" autofocus/);
    expect(await open()).not.toContain("autofocus");
  });

  it("leaves every other sign-in page as it was", async () => {
    const headings = [["/login", "Sign in to your photos"], ["/login?next=/host/events/1", "Sign in"], ["/login?next=/host/new/else", "Sign in to your photos"]];
    for (const [path = "", heading] of headings) {
      const page = await open(path);
      expect(page, path).toContain(`<h1>${heading}</h1>`);
      expect(page, path).not.toContain('class="sign"');
    }
    expect(await correct("a@example.com", "/host")).toContain("<h1>Sign in to your photos</h1>");
  });

  it("writes the typed name on the sign, smaller when it is long, and goes back to Your event when it is cleared", () => {
    expect(eventNameOnSign("  Sam & Alex  ", LONG_NAME_CHARS)).toEqual({ text: "Sam & Alex", isLong: false });
    expect(eventNameOnSign("   ", LONG_NAME_CHARS)).toEqual({ text: "Your event", isLong: false });
    expect(eventNameOnSign("x".repeat(LONG_NAME_CHARS), LONG_NAME_CHARS).isLong).toBe(false);
    expect(eventNameOnSign("x".repeat(LONG_NAME_CHARS + 1), LONG_NAME_CHARS).isLong).toBe(true);
  });
});
