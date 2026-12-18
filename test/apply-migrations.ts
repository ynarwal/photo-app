import { applyD1Migrations, env } from "cloudflare:test";
import { afterAll, vi } from "vitest";

const TABLES = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'";

async function dropTables(): Promise<void> {
  const tables = await env.DB.prepare(TABLES).all<{ name: string }>();
  const drops = tables.results.map(({ name }) => env.DB.prepare(`DROP TABLE "${name}"`));
  if (drops.length > 0) await env.DB.batch([env.DB.prepare("PRAGMA defer_foreign_keys = ON"), ...drops]);
}

async function emptyBucket(): Promise<void> {
  for (;;) {
    const { objects, truncated } = await env.PHOTOS.list();
    if (objects.length > 0) await env.PHOTOS.delete(objects.map((object) => object.key));
    if (!truncated) return;
  }
}

// Test files share a worker, so each one starts with a newly migrated database, an empty bucket and real globals.
await Promise.all([dropTables(), emptyBucket()]);
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
