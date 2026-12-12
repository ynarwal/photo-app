import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { runExpiry } from "../src/index";

const DAY = 24 * 60 * 60 * 1000;

async function hashes(table: string) {
  const rows = await env.DB.prepare(`SELECT token_hash FROM ${table} WHERE email = 'cleanup@example.com'`).all<{ token_hash: string }>();
  return rows.results.map((r) => r.token_hash).sort();
}

it("daily job deletes expired sessions and sign-in links expired over a day ago", async () => {
  const now = Date.now();
  const sessions = [
    ["s-old", now - 1000],
    ["s-live", now + DAY],
  ] as const;
  const tokens = [
    ["t-old", now - 2 * DAY],
    ["t-recent", now - 1000],
    ["t-live", now + 600_000],
  ] as const;
  for (const [hash, expiresAt] of sessions) {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'cleanup@example.com', ?)").bind(hash, expiresAt).run();
  }
  for (const [hash, expiresAt] of tokens) {
    await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (?, 'cleanup@example.com', ?)").bind(hash, expiresAt).run();
  }

  await runExpiry(env, now);

  expect(await hashes("sessions")).toEqual(["s-live"]);
  expect(await hashes("login_tokens")).toEqual(["t-live", "t-recent"]);
});
