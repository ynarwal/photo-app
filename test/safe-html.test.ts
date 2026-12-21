import { describe, expect, it } from "vitest";
import { escapeHtml, previewTags, safeHtml, styleText } from "../src/core/html";
import { guestHead } from "../src/core/layout";
import type { EventRow } from "../src/core/event";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

const EVIL = "<script>alert(1)</script>";
const ESCAPED = "&#60;script&#62;alert(1)&#60;/script&#62;";
const IMPORTS_HONO_RAW = /import\s*\{[^}]*\braw\b[^}]*\}\s*from\s*["']hono\/html["']/;

function filesImportingRaw(files: Record<string, string>): string[] {
  return Object.entries(files)
    .filter(([path, source]) => !path.endsWith("/src/core/html.ts") && IMPORTS_HONO_RAW.test(source))
    .map(([path]) => path);
}

describe("raw()", () => {
  it("comes only from src/core/html.ts", () => {
    expect(filesImportingRaw(SOURCE_FILES)).toEqual([]);
  });

  it("is caught when another file imports it from hono/html", () => {
    const files = {
      "../src/core/html.ts": 'import { raw as honoRaw } from "hono/html";',
      "../src/page.tsx": 'import { raw } from "hono/html";',
      "../src/other.tsx": 'import { html, raw } from "hono/html";',
      "../src/fine.tsx": 'import { raw } from "./html";',
    };
    expect(filesImportingRaw(files)).toEqual(["../src/page.tsx", "../src/other.tsx"]);
  });
});

describe("builders that take event or guest text", () => {
  const event: EventRow = { id: 1, host_email: "h@example.com", name: EVIL, event_date: "2026-06-01", share_token: "ab".repeat(16), expires_at: 0, wrapper: "plum", site_id: null, site_origin: null };

  it("escape the event name in the guest head", () => {
    const head = guestHead(event);
    expect(head).not.toContain(EVIL);
    expect(head).toContain(`content="${ESCAPED}"`);
    expect(head).toContain(`content="Add your photos to ${ESCAPED}"`);
  });

  it("escape the title and description in the preview tags", () => {
    const tags = previewTags(EVIL, EVIL);
    expect(tags).not.toContain(EVIL);
    expect(tags).toContain(`<meta property="og:title" content="${ESCAPED}">`);
  });

  it("escape text placed into a safeHtml template", () => {
    expect(safeHtml`<p>${escapeHtml(EVIL)}</p>`).toBe(`<p>${ESCAPED}</p>`);
  });

  it("keep CSS from closing its style element", () => {
    expect(styleText(`a::after { content: "</style>${EVIL}"; }`)).not.toContain("</");
    expect(styleText("main > p { color: red; }")).toBe("main > p { color: red; }");
  });
});
