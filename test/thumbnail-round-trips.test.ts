import { env } from "cloudflare:test";
import { photoRoute } from "../src/photo-routes";
import { expect, it } from "vitest";

const MAX_QUERIES = 2;
const TOKEN = "d".repeat(32);
const PHOTO_ID = "11111111-1111-1111-1111-111111111111";

function countQueries(db: D1Database, counter: { queries: number }): D1Database {
  const countedMethods = ["first", "all", "run", "raw"];
  const wrapStatement = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, property) {
        const value = Reflect.get(target, property);
        if (property === "bind") return (...args: unknown[]) => wrapStatement(target.bind(...args));
        if (typeof property === "string" && countedMethods.includes(property)) {
          return (...args: unknown[]) => {
            counter.queries += 1;
            return value.apply(target, args);
          };
        }
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => wrapStatement(target.prepare(sql));
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

it("serves a public thumbnail with at most two D1 queries", async () => {
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind("h@example.com", "Trips", "2026-06-01", TOKEN, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO_ID, event!.id, "Zoe", "image/png", Date.now())
    .run();
  await env.PHOTOS.put(`events/${event!.id}/${PHOTO_ID}/thumb`, "thumb-bytes");

  const counter = { queries: 0 };
  const countingEnv = { ...env, DB: countQueries(env.DB, counter) } as Env;
  const request = new Request(`https://example.com/e/${TOKEN}/photos/${PHOTO_ID}/thumb`);
  const response = await photoRoute(request, countingEnv, new URL(request.url), []);

  expect(response!.status).toBe(200);
  expect(await response!.text()).toBe("thumb-bytes");
  expect(counter.queries).toBeLessThanOrEqual(MAX_QUERIES);
});
