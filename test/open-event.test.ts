import { describe, expect, it } from "vitest";
import type { OpenEvent } from "../src/core/queries";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx,js}", { query: "?raw", import: "default", eager: true });
const ACCESS_FILE = "../src/core/queries.ts";
const INVITES_FILE = "../src/features/invites/queries.ts";
const LOOKUP_CLAUSE = /WHERE\s+share_token\s*=\s*\?/i;
const BRAND_BUILD = /<OpenEvent>|as\s+OpenEvent\b|satisfies\s+OpenEvent\b/;
// The invite link request finds invite-only events, which never become an OpenEvent.
const ALLOWED_INVITE_QUERIES = ["`SELECT id, name, ${EVENT_SITE_ORIGIN} FROM events WHERE share_token = ? AND invite_only = 1 AND ${EVENT_LIVE}`"];

function strayLines(files: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    if (file === ACCESS_FILE) continue;
    text.split("\n").forEach((line, index) => {
      const isAllowedLookup = file === INVITES_FILE && ALLOWED_INVITE_QUERIES.some((query) => line.includes(query));
      const isLookup = LOOKUP_CLAUSE.test(line) && !isAllowedLookup;
      if (isLookup || BRAND_BUILD.test(line)) found.push(`${file}:${index + 1}`);
    });
  }
  return found;
}

describe("open event", () => {
  it("looks events up by share token and builds OpenEvent only in src/core/queries.ts", () => {
    expect(Object.keys(SOURCE_FILES)).toContain(ACCESS_FILE);
    expect(strayLines(SOURCE_FILES)).toEqual([]);
  });

  it("keeps the allowed invite query in src/features/invites/queries.ts, once", () => {
    for (const query of ALLOWED_INVITE_QUERIES) {
      expect(SOURCE_FILES[INVITES_FILE]!.split(query).length - 1, query).toBe(1);
    }
  });

  it("names the file and line of a lookup or brand written anywhere else", () => {
    const sample = {
      "../src/sample.ts": 'const a = 1;\nawait env.DB.prepare("SELECT * FROM events WHERE share_token  =  ?");',
      "../src/forged.ts": "const e = row as OpenEvent;\nawait db.first<OpenEvent>();",
      "../src/revoke.ts": 'env.DB.prepare("UPDATE events SET share_token = ? WHERE id = ?");',
      [INVITES_FILE]: 'env.DB.prepare("SELECT 1 FROM events WHERE share_token = ? AND invite_only = 0")',
      [ACCESS_FILE]: 'env.DB.prepare("SELECT * FROM events WHERE share_token = ?").first<OpenEvent>()',
    };
    expect(strayLines(sample)).toEqual(["../src/sample.ts:2", "../src/forged.ts:1", "../src/forged.ts:2", `${INVITES_FILE}:1`]);
  });

  it("brands OpenEvent with a unique symbol that src/core/queries.ts keeps to itself", () => {
    const source = SOURCE_FILES[ACCESS_FILE]!;
    expect(source).toContain("declare const OPEN: unique symbol;");
    expect(source).toMatch(/export type OpenEvent = [^\n]*readonly \[OPEN\]: true/);
    expect(source).not.toMatch(/export\s*\{[^}]*\bOPEN\b|export declare const OPEN/);
  });

  it("lets nothing but src/core/queries.ts build an OpenEvent", () => {
    const plainEvent: Pick<OpenEvent, Extract<keyof OpenEvent, string>> = {
      id: 1,
      host_email: "host@example.com",
      name: "Party",
      event_date: "2026-06-01",
      photos_so_far: 0,
      end_date: null,
      share_token: "a".repeat(32),
      expires_at: 0,
      site_id: null,
      site_origin: null,
      reveal_mode: "now",
      reveal_at: null,
      just_me: 0,
      approval_required: 0,
  flag_photos: 0,
      photo_map: 0,
      likes_enabled: 1,
      comments_enabled: 1,
      plan: "free",
      site_theme: null,
    };
    // @ts-expect-error A plain object is not an OpenEvent.
    const forgedEvent: OpenEvent = plainEvent;
    expect(forgedEvent.id).toBe(1);
  });
});
