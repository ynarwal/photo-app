import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { sessionEmail } from "../src/core/host-session";

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

it("looks up the signed-in host once per request", async () => {
  const token = "cache-test-token";
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(token), "cache@example.com", Date.now() + 60_000)
    .run();

  let queries = 0;
  const countingDb = new Proxy(env.DB, {
    get(target, property) {
      if (property === "prepare") {
        return (sql: string) => {
          queries += 1;
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const countingEnv = { ...env, DB: countingDb } as Env;

  const request = new Request("https://example.com/", { headers: { cookie: `session=${token}` } });
  const first = await sessionEmail(request, countingEnv);
  const second = await sessionEmail(request, countingEnv);

  expect(first).toBe("cache@example.com");
  expect(second).toBe("cache@example.com");
  expect(queries).toBe(1);
});
