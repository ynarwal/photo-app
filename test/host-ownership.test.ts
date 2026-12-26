import { describe, expect, it } from "vitest";
import type { EventHost, OwnedEvent } from "../src/core/host-session";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx,js}", { query: "?raw", import: "default", eager: true });
const HOST_FILE = "../src/core/queries.ts";
const OWNERSHIP_CLAUSE = /host_email\s*=\s*(\?|signed_in_email|\()/i;
// The ownership check in ownedEvent, and the list of a host's own events on /host.
const ALLOWED_QUERIES = ["LEFT JOIN events ON events.id = ? AND (site_id IS NULL AND host_email = signed_in_email OR site_id IN", "FROM events WHERE site_id IS NULL AND host_email = (${SIGNED_IN}) OR site_id IN"];

function ownershipClauses(files: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    text.split("\n").forEach((line, index) => {
      if (!OWNERSHIP_CLAUSE.test(line)) return;
      const isAllowed = file === HOST_FILE && ALLOWED_QUERIES.some((query) => line.includes(query));
      if (!isAllowed) found.push(`${file}:${index + 1}`);
    });
  }
  return found;
}

describe("host ownership", () => {
  it("checks ownership only in ownedEvent and the host's event list", () => {
    expect(Object.keys(SOURCE_FILES)).toContain(HOST_FILE);
    expect(ownershipClauses(SOURCE_FILES)).toEqual([]);
  });

  it("keeps both allowed queries in src/core/queries.ts, once each", () => {
    for (const query of ALLOWED_QUERIES) {
      expect(SOURCE_FILES[HOST_FILE]!.split(query).length - 1, query).toBe(1);
    }
  });

  it("names the file and line of an ownership clause written anywhere else", () => {
    const sample = {
      "../src/sample.ts": 'const a = 1;\nawait env.DB.prepare("UPDATE events SET name = ? WHERE id = ? AND host_email = ?");',
      [HOST_FILE]: 'env.DB.prepare("SELECT 1 FROM events WHERE id = ?  AND host_email=?")',
    };
    expect(ownershipClauses(sample)).toEqual(["../src/sample.ts:2", `${HOST_FILE}:1`]);
  });

  it("lets nothing but ownedEvent and eventHost build their types", () => {
    const plainEvent: Pick<OwnedEvent, Extract<keyof OwnedEvent, string>> = {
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
      extended: 0,
      kit_line: null,
      faces_enabled: 0,
      protected: 0,
      cover_photo_id: null,
      welcome_note: null,
      welcome_signature: null,
      checklist_done: "",
      plan: "free",
      approval_required: 0,
  flag_photos: 0,
      photo_map: 0,
      just_me: 0,
      likes_enabled: 1,
      comments_enabled: 1,
      invite_only: 0,
      reveal_mode: "now",
      reveal_at: null,
      signed_in_email: "host@example.com",
      site_theme: null,
    };
    // @ts-expect-error A plain object is not an OwnedEvent.
    const forgedEvent: OwnedEvent = plainEvent;

    const plainHost: Pick<EventHost, Extract<keyof EventHost, string>> = { role: "host", eventId: 1 };
    // @ts-expect-error A plain object is not an EventHost.
    const forgedHost: EventHost = plainHost;

    expect([forgedEvent.id, forgedHost.eventId]).toEqual([1, 1]);
  });
});
