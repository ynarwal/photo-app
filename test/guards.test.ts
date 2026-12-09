import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx,js}", { query: "?raw", import: "default", eager: true });
const source = Object.values(SOURCE_FILES).join("\n");

const ALLOWED_BINDINGS = ["DB", "PHOTOS", "RESEND_API_KEY", "TEST_MIGRATIONS"];
const ALLOWED_HOSTS = ["api.resend.com", "photos.ynarwal.com"];
const DESTRUCTIVE_SQL = /\b(DROP|DELETE|UPDATE|RENAME|REPLACE|TRUNCATE)\b/i;
const MIGRATIONS_ALLOWED_TO_CHANGE_DATA = ["0004_event_expiry.sql"];

describe("guards the factory may not loosen", () => {
  it("scans every source file, not just src/index.ts", () => {
    expect(Object.keys(SOURCE_FILES)).toEqual(expect.arrayContaining(["../src/index.ts", "../src/pages/landing.ts"]));
  });

  it("adds no new bindings, so no new paid Cloudflare service", () => {
    const bindings = Object.keys(env).filter((key) => !key.startsWith("__VITEST_POOL_WORKERS_"));
    expect(bindings.sort()).toEqual([...ALLOWED_BINDINGS].sort());
  });

  it("calls no outside service beyond the ones already in use", () => {
    const hosts = [...source.matchAll(/https:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]!.toLowerCase());
    expect([...new Set(hosts)].sort()).toEqual([...ALLOWED_HOSTS].sort());
  });

  it("has migrations that only add, never drop, delete or rewrite data", () => {
    for (const migration of env.TEST_MIGRATIONS) {
      if (MIGRATIONS_ALLOWED_TO_CHANGE_DATA.includes(migration.name)) continue;
      const sql = migration.queries.join("\n").replace(/ON DELETE CASCADE/gi, "");
      expect(sql, migration.name).not.toMatch(DESTRUCTIVE_SQL);
    }
  });
});
