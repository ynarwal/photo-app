import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { guestEvent } from "../src/event-page";

it("sends the head before the photo query finishes", async () => {
  const token = "b".repeat(32);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Streamy", "2026-06-01", token, Date.now())
    .run();

  let releaseBatch = () => {};
  const batchGate = new Promise<void>((resolve) => {
    releaseBatch = resolve;
  });
  const slowDb = new Proxy(env.DB, {
    get(target, property) {
      if (property === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          await batchGate;
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const request = new Request(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
  const response = await guestEvent(request, { ...env, DB: slowDb } as Env, token, false);

  expect(response.status).toBe(200);
  const reader = response.body!.getReader();
  const first = await reader.read();
  const firstChunk = new TextDecoder().decode(first.value);
  expect(firstChunk).toContain("</head>");
  expect(firstChunk).toContain("<body");
  expect(firstChunk).not.toContain('id="grid"');

  releaseBatch();
  let rest = "";
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    rest += new TextDecoder().decode(chunk.value);
  }
  expect(rest).toContain('id="grid"');
  expect(rest).toContain("</html>");
});
