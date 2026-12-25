import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { app } from "../src/index";
import { expect, it } from "vitest";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const FIRST_PHOTO_ROUND_TRIPS = 5;
const SECOND_PHOTO_ROUND_TRIPS = 4;
const TOKEN = "e".repeat(32);
const GUEST = "33333333-3333-3333-3333-333333333333";
const GUEST_COOKIE = await signedGuestCookie(TOKEN, GUEST);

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

let byteCount = 0;
async function uploadCountingTrips(): Promise<number> {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", 10 + ++byteCount)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  const cookie = `guest_name=Zoe; ${GUEST_COOKIE}`;
  const request = new Request(`https://example.com/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie } });
  const counter = { trips: 0 };
  const countingEnv = { ...env, DB: countRoundTrips(env.DB, counter) } as Env;
  const ctx = createExecutionContext();
  const response = await app.fetch(request, countingEnv, ctx);
  expect(response!.status).toBe(201);
  const tripsBeforeResponse = counter.trips;
  await waitOnExecutionContext(ctx);
  return tripsBeforeResponse;
}

it("stores a guest's first and second photo in a fixed number of D1 round trips", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, ?, ?, ?, ?, 'free')")
    .bind("h@example.com", "Trips", "2026-06-01", TOKEN, Date.now())
    .run();

  expect(await uploadCountingTrips()).toBe(FIRST_PHOTO_ROUND_TRIPS);
  expect(await uploadCountingTrips()).toBe(SECOND_PHOTO_ROUND_TRIPS);
  const photos = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos").first<{ n: number }>();
  expect(photos!.n).toBe(2);
});
