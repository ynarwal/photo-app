import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { PHOTO_TABLES } from "../src/core/photos";
import { EVENT_TABLES } from "../src/features/expiry/queries";

// Tables that keep rows with an event_id or photo_id after the event is deleted, on purpose. Say why beside each.
// pack_credits: a used credit stays used after its event is deleted, or deleting events would refill the pack.
const KEPT: string[] = ["pack_credits"];

async function tablesWithColumn(column: string): Promise<string[]> {
  const rows = await env.DB.prepare(
    `SELECT m.name AS name FROM sqlite_master m JOIN pragma_table_info(m.name) c
     WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%' AND m.name != 'd1_migrations' AND c.name = ?
     ORDER BY m.name`,
  )
    .bind(column)
    .all<{ name: string }>();
  return rows.results.map((row) => row.name);
}

function missing(tables: string[], list: string[]): string[] {
  return tables.filter((table) => !list.includes(table) && !KEPT.includes(table));
}

describe("deleting an event or photo covers every table that points at it", () => {
  it("lists every table with an event_id column in EVENT_TABLES", async () => {
    const tables = await tablesWithColumn("event_id");
    expect(tables).toContain("photos");
    expect(missing(tables, EVENT_TABLES), "add these tables to EVENT_TABLES in src/features/expiry/queries.ts, or to KEPT here").toEqual([]);
  });

  it("lists every table with a photo_id column in PHOTO_TABLES", async () => {
    const tables = await tablesWithColumn("photo_id");
    expect(tables).toContain("likes");
    expect(missing(tables, PHOTO_TABLES), "add these tables to PHOTO_TABLES in src/core/photos.ts, or to KEPT here").toEqual([]);
  });

  it("names only tables that exist with that column", async () => {
    expect(EVENT_TABLES.filter((table) => KEPT.includes(table))).toEqual([]);
    expect(PHOTO_TABLES.filter((table) => KEPT.includes(table))).toEqual([]);
    expect(missing(EVENT_TABLES, await tablesWithColumn("event_id"))).toEqual([]);
    expect(missing(PHOTO_TABLES, await tablesWithColumn("photo_id"))).toEqual([]);
  });

  it("fails naming a new table with an event_id or photo_id column", async () => {
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE future_feature (event_id INTEGER NOT NULL)"),
      env.DB.prepare("CREATE TABLE future_photo_feature (photo_id TEXT NOT NULL)"),
    ]);
    expect(missing(await tablesWithColumn("event_id"), EVENT_TABLES)).toEqual(["future_feature"]);
    expect(missing(await tablesWithColumn("photo_id"), PHOTO_TABLES)).toEqual(["future_photo_feature"]);
    await env.DB.batch([env.DB.prepare("DROP TABLE future_feature"), env.DB.prepare("DROP TABLE future_photo_feature")]);
  });
});
