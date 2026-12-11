import { createHash, randomBytes } from "node:crypto";
import type { Browser } from "@playwright/test";
import { BASE_URL, runSql } from "../worker";
export { BASE_URL };

export const RUN = randomBytes(3).toString("hex");
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export async function signedInHost(browser: Browser, label: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${label}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

export function runSqlForEvent(name: string, statements: (id: string) => string[]) {
  const out = runSql(`SELECT id FROM events WHERE name = '${name}'`);
  const id = /"id":\s*(\d+)/.exec(out)![1]!;
  for (const sql of statements(id)) runSql(sql);
}
