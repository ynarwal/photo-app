import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { challenges } from "../src/features/challenges";
import { guestEvent } from "../src/features/event-page/routes";
import { faces } from "../src/features/faces";
import { guestbook } from "../src/features/guestbook";
import { logo } from "../src/features/logo";
import { reveal } from "../src/features/reveal";

const PARTS = [challenges, faces, guestbook, logo, reveal].flatMap((feature) => feature.eventPage ?? []);

const MAX_ROUND_TRIPS = 3;

function countRoundTrips(db: D1Database, counter: { trips: number }): D1Database {
  const countedMethods = ["first", "all", "run", "raw"];
  const wrapStatement = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, property) {
        const value = Reflect.get(target, property);
        if (property === "bind") return (...args: unknown[]) => wrapStatement(target.bind(...args));
        if (typeof property === "string" && countedMethods.includes(property)) {
          return (...args: unknown[]) => {
            counter.trips += 1;
            return value.apply(target, args);
          };
        }
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => wrapStatement(target.prepare(sql));
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => {
          counter.trips += 1;
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

it("loads the guest event page in at most three D1 round trips", async () => {
  const token = "b".repeat(32);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Trips", "2026-06-01", token, Date.now())
    .run();

  const counter = { trips: 0 };
  const countingEnv = { ...env, DB: countRoundTrips(env.DB, counter) } as Env;
  const request = new Request(`https://example.com/e/${token}`, { headers: { cookie: "guest_name=Zoe" } });
  const response = await guestEvent(request, countingEnv, token, false, PARTS);

  expect(response.status).toBe(200);
  expect(await response.text()).toContain("Trips");
  expect(counter.trips).toBeLessThanOrEqual(MAX_ROUND_TRIPS);
  const opens = await env.DB.prepare("SELECT COUNT(*) AS n FROM guest_opens").first<{ n: number }>();
  expect(opens!.n).toBe(1);
});
