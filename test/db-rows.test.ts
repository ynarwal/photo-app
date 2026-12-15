import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { checkGenerated, REGENERATE_COMMAND, rowTypesSource, tsType, typeName, type Table } from "../scripts/db-rows";

const GENERATED = Object.values(import.meta.glob<string>("../src/core/db-rows.generated.ts", { query: "?raw", import: "default", eager: true }))[0] ?? "";

const PHOTOS: Table = {
  name: "photos",
  columns: [
    { name: "id", type: "TEXT", notNull: false, primaryKey: true },
    { name: "event_id", type: "INTEGER", notNull: true, primaryKey: false },
    { name: "album_id", type: "INTEGER", notNull: false, primaryKey: false },
    { name: "guest_name", type: "TEXT", notNull: true, primaryKey: false },
  ],
};

type TableInfo = { name: string; type: string; notnull: number; pk: number };

async function tablesInTestDatabase(): Promise<Table[]> {
  const names = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
  return Promise.all(
    names.results.map(async ({ name }) => {
      const info = await env.DB.prepare(`PRAGMA table_info("${name}")`).all<TableInfo>();
      const columns = info.results.map((row) => ({ name: row.name, type: row.type, notNull: row.notnull === 1, primaryKey: row.pk > 0 }));
      return { name, columns };
    }),
  );
}

describe("generated row types", () => {
  it("match the schema the migrations build in the test database", async () => {
    expect(rowTypesSource(await tablesInTestDatabase())).toBe(GENERATED);
  });

  it("write one type per table with nullability from the schema", () => {
    const source = rowTypesSource([PHOTOS]);
    expect(source).toContain(["export type PhotosRow = {", "  id: string;", "  event_id: number;", "  album_id: number | null;", "  guest_name: string;", "};"].join("\n"));
  });

  it("leave out SQLite's and D1's own tables and sort the rest by name", () => {
    const source = rowTypesSource([PHOTOS, { name: "d1_migrations", columns: [] }, { name: "_cf_KV", columns: [] }, { name: "albums", columns: [] }]);
    expect(source).not.toContain("D1MigrationsRow");
    expect(source).not.toContain("CfKVRow");
    expect(source.indexOf("AlbumsRow")).toBeLessThan(source.indexOf("PhotosRow"));
  });

  it("name types after their table and map SQLite types to TypeScript", () => {
    expect(typeName("photo_uploaders")).toBe("PhotoUploadersRow");
    expect(["INTEGER", "TEXT", "VARCHAR(20)", "REAL", "BLOB", ""].map(tsType)).toEqual(["number", "string", "string", "number", "ArrayBuffer", "ArrayBuffer"]);
  });
});

describe("the stale file check", () => {
  const fresh = rowTypesSource([PHOTOS]);

  it("passes when the file matches", () => {
    expect(checkGenerated(fresh, fresh).exitCode).toBe(0);
  });

  it("fails on a stale file and prints the command to regenerate it", () => {
    const stale = fresh.replace("  album_id: number | null;\n", "");
    const verdict = checkGenerated(stale, fresh);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("out of date");
    expect(verdict.message).toContain(REGENERATE_COMMAND);
  });

  it("fails when the file is missing", () => {
    const verdict = checkGenerated(null, fresh);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.message).toContain("missing");
  });
});
