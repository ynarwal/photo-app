import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { requestTimeZone } from "../src/core/html";

const ORIGIN = "https://example.com";
const HOST = "zone-host@example.com";
const COOKIE = "session=zone-session";

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("zone-session"), HOST, Date.now() + 3600_000).run();
});

function post(path: string, fields: Record<string, string>, timezone?: string): Promise<Response> {
  const cf = (timezone === undefined ? {} : { timezone }) as never;
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { method: "POST", body: new URLSearchParams(fields), headers: { cookie: COOKIE }, redirect: "manual", cf }));
}

async function create(timezone?: string): Promise<number> {
  const response = await post("/host", { name: "Wedding", date: "2031-06-04" }, timezone);
  expect(response.status).toBe(303);
  return Number(/\/host\/events\/(\d+)$/.exec(response.headers.get("location") ?? "")?.[1]);
}

const timeZoneOf = (id: number) => env.DB.prepare("SELECT time_zone FROM events WHERE id = ?").bind(id).first("time_zone");

describe("requestTimeZone", () => {
  it.each([
    { given: "a known zone", cf: { timezone: "Europe/London" }, zone: "Europe/London" },
    { given: "no zone", cf: {}, zone: null },
    { given: "an empty zone", cf: { timezone: "" }, zone: null },
    { given: "a zone that doesn't exist", cf: { timezone: "Mars/Olympus" }, zone: null },
  ])("gives $zone for $given", ({ cf, zone }) => {
    expect(requestTimeZone(new Request(ORIGIN, { cf: cf as never }))).toBe(zone);
  });
});

describe("an event's time zone", () => {
  it("is the host's when they create the event", async () => {
    expect(await timeZoneOf(await create("Europe/London"))).toBe("Europe/London");
  });

  it("is left out, and the event still made, when none is found", async () => {
    const id = await create();
    expect(await env.DB.prepare("SELECT name FROM events WHERE id = ?").bind(id).first("name")).toBe("Wedding");
    expect(await timeZoneOf(id)).toBeNull();
  });

  it("follows the host when they change the dates", async () => {
    const id = await create("Europe/London");
    expect((await post(`/host/events/${id}/details`, { name: "Wedding", date: "2031-06-05" }, "America/New_York")).status).toBe(303);
    expect(await timeZoneOf(id)).toBe("America/New_York");
  });

  it("stays when only the name changes, or when the new dates come with no time zone", async () => {
    const id = await create("Europe/London");
    await post(`/host/events/${id}/details`, { name: "Renamed", date: "2031-06-04" }, "America/New_York");
    expect(await timeZoneOf(id)).toBe("Europe/London");
    await post(`/host/events/${id}/details`, { name: "Renamed", date: "2031-06-05" });
    expect(await timeZoneOf(id)).toBe("Europe/London");
  });

  it("stays empty on an older event whose host saves it from nowhere known", async () => {
    const id = await create();
    expect((await post(`/host/events/${id}/details`, { name: "Wedding", date: "2031-06-06" })).status).toBe(303);
    expect(await timeZoneOf(id)).toBeNull();
    expect((await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: COOKIE } })).status).toBe(200);
  });
});
