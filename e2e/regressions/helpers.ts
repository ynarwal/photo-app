import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import type { Browser } from "@playwright/test";

export const BASE_URL = "http://localhost:8787";
export const RUN = randomBytes(3).toString("hex");
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export async function signedInHost(browser: Browser, label: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${label}-${RUN}@example.com', ${Date.now() + 3600_000})`;
  execFileSync("npx", ["wrangler", "d1", "execute", "photo-app", "--local", "--command", sql]);
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}
