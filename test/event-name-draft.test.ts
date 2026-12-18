import { describe, expect, it } from "vitest";
import { DRAFT_LIFETIME_MS, parseDraft, parseEventName } from "../src/client/_event-name-draft";

const NOW = 1_800_000_000_000;

function saved(fields: Record<string, unknown>): string {
  return JSON.stringify({ name: "Anna’s 40th", savedAt: NOW, wasOffered: false, ...fields });
}

describe("an event name typed on the landing page", () => {
  it("is trimmed, and nothing is kept when there is nothing in it", () => {
    expect(parseEventName("  Anna’s 40th ", 200)).toBe("Anna’s 40th");
    expect(parseEventName("   ", 200)).toBeNull();
  });

  it("is cut to the form's limit without leaving half an emoji", () => {
    expect(parseEventName("abcdef", 4)).toBe("abcd");
    expect(parseEventName("abc🎉", 4)).toBe("abc");
    expect(parseEventName("ab🎉c", 4)).toBe("ab🎉");
  });

  it("is kept as plain text, markup and all", () => {
    expect(parseEventName("<b>Us</b>", 200)).toBe("<b>Us</b>");
  });
});

describe("the name waiting in the browser", () => {
  it("comes back with whether a form has offered it", () => {
    expect(parseDraft(saved({}), 200, NOW + 1000)).toEqual({ name: "Anna’s 40th", savedAt: NOW, wasOffered: false });
    expect(parseDraft(saved({ wasOffered: true }), 200, NOW)?.wasOffered).toBe(true);
  });

  it("is forgotten after an hour, or when its time makes no sense", () => {
    expect(parseDraft(saved({}), 200, NOW + DRAFT_LIFETIME_MS - 1)).not.toBeNull();
    expect(parseDraft(saved({}), 200, NOW + DRAFT_LIFETIME_MS)).toBeNull();
    expect(parseDraft(saved({ savedAt: NOW + 1 }), 200, NOW)).toBeNull();
  });

  it("is ignored when something else wrote there", () => {
    for (const junk of [null, "", "{", "null", "[]", '"Anna"', saved({ name: 5 }), saved({ name: " " }), saved({ savedAt: "now" }), '{"name":"Anna"}']) {
      expect(parseDraft(junk, 200, NOW), String(junk)).toBeNull();
    }
  });

  it("is held to the form's limit again when it is read", () => {
    expect(parseDraft(saved({ name: "x".repeat(500) }), 200, NOW)?.name).toHaveLength(200);
  });
});
