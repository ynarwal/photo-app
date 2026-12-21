import { describe, expect, it } from "vitest";
import { qrSvg } from "../src/core/html";
import { EVENT_NAME_MAX } from "../src/features/host-home";
import { LONG_NAME_CHARS } from "../src/features/print-kit";
import { tentName, tentNews } from "../src/features/demo/client/_table-tent";
import { landingPage } from "../src/pages/landing";
import { LANDING_CSS } from "../src/pages/landing-styles";

describe("landing table tent", () => {
  it("shows the sample event’s name, QR code and link", () => {
    const page = landingPage(false);
    const tent = page.slice(page.indexOf('class="tent"'), page.indexOf('class="cta tent-create"'));
    expect(tent).toContain("<h3>Maya &#38; Theo’s wedding</h3>");
    expect(tent).toContain("<svg");
    expect(tent).toContain("localhost:8787/demo");
    expect(tent).not.toContain("/e/demo");
    expect(tent).toContain(qrSvg("http://localhost:8787/demo"));
    expect(tent).not.toContain(qrSvg("http://localhost:8787/e/demo"));
    expect(tent).toContain("Scan to add your photos, no app needed");
  });
});

describe("a visitor's own name on the table tent", () => {
  it("shows what they type, trimmed, and the sample's name while there is nothing", () => {
    expect(tentName("  Anna’s 40th ", "Lisbon trip", 32)).toEqual({ name: "Anna’s 40th", isLong: false });
    expect(tentName("   ", "Lisbon trip", 32)).toEqual({ name: "Lisbon trip", isLong: false });
  });

  it("sets a name smaller past the same length as the print kit, counting an emoji once", () => {
    expect(tentName("a".repeat(LONG_NAME_CHARS), "", LONG_NAME_CHARS).isLong).toBe(false);
    expect(tentName("a".repeat(LONG_NAME_CHARS + 1), "", LONG_NAME_CHARS).isLong).toBe(true);
    expect(tentName("🎉".repeat(LONG_NAME_CHARS), "", LONG_NAME_CHARS).isLong).toBe(false);
    expect(landingPage(false)).toContain(`<div class="tent" data-long-after="${LONG_NAME_CHARS}">`);
  });

  it("tells screen readers what the tent says", () => {
    expect(tentNews("Anna’s 40th")).toBe("The table tent says “Anna’s 40th”.");
  });

  it("scales the typed link with the tent on wide screens, as the printed tent does", () => {
    const wide = LANDING_CSS.slice(LANDING_CSS.indexOf(".landing .tent-qr { width: 26cqw; }"));
    expect(wide).toContain(".landing .tent .tent-url { font-size: max(11px, 1.8cqw); }");
    expect(wide).toContain(".landing .tent .tent-url span { font-size: max(11px, 1.5cqw); }");
  });

  it("takes names up to the new event form's limit, and shows no field until it works", () => {
    const page = landingPage(false);
    expect(page).toMatch(new RegExp(`<label class="tent-field" hidden>Your event’s name <input type="text" maxlength="${EVENT_NAME_MAX}"`));
    expect(page).not.toMatch(/<label class="tent-field"[^>]*>[^<]*<input[^>]* name="/);
    expect(LANDING_CSS).toContain(".landing [data-scripted] .tent-field[hidden] { display: block !important; visibility: hidden; }");
  });

  it("leads a visitor to sign in and a host straight to the form, with no name in the link", () => {
    expect(landingPage(false)).toContain('<a class="cta tent-create" href="/login?next=/host/new">Create this event');
    expect(landingPage(true)).toContain('<a class="cta tent-create" href="/host/new">Create this event');
  });
});
