import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

async function request(email: string, ip: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  const response = await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": ip },
    body: new URLSearchParams({ email }),
  });
  return { response, spy };
}

it("allows 5 links per email an hour, then asks to wait without sending", async () => {
  for (let i = 0; i < 5; i++) {
    const { response } = await request("limit-email@example.com", `10.0.1.${i}`);
    expect(response.status).toBe(200);
  }
  vi.restoreAllMocks();
  const { response, spy } = await request("limit-email@example.com", "10.0.1.99");
  expect(response.status).toBe(429);
  expect(response.headers.get("content-type")).toContain("text/html");
  expect(await response.text()).toContain("wait");
  expect(spy).not.toHaveBeenCalled();
});

it("counts only links from the last hour toward the email limit", async () => {
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now - 70 * 60 * 1000);
  for (let i = 0; i < 5; i++) await request("limit-window@example.com", `10.0.4.${i}`);
  vi.spyOn(Date, "now").mockReturnValue(now);

  const { response } = await request("limit-window@example.com", "10.0.4.99");

  expect(response.status).toBe(200);
});

it("allows 20 links per IP an hour, then asks to wait without sending", async () => {
  for (let i = 0; i < 20; i++) {
    const { response } = await request(`limit-ip-${i}@example.com`, "10.0.2.1");
    expect(response.status).toBe(200);
  }
  vi.restoreAllMocks();
  const { response, spy } = await request("limit-ip-next@example.com", "10.0.2.1");
  expect(response.status).toBe(429);
  expect(spy).not.toHaveBeenCalled();
});

it("the daily job prunes attempts older than an hour", async () => {
  const old = Date.now() - 2 * 60 * 60 * 1000;
  await env.DB.prepare("INSERT INTO login_attempts (ip, attempted_at) VALUES ('10.0.3.1', ?)").bind(old).run();
  await runExpiry(env);
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = '10.0.3.1'").first<{ n: number }>();
  expect(row!.n).toBe(0);
});

it("tells the sign-in sheet on a page to wait too, as JSON it can show", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
  const fromSheet = (n: number) =>
    exports.default.fetch(`${ORIGIN}/login`, { method: "POST", headers: { accept: "application/json", "cf-connecting-ip": `10.0.5.${n}` }, body: new URLSearchParams({ email: "limit-sheet@example.com" }) });
  for (let i = 0; i < 5; i++) expect((await fromSheet(i)).status).toBe(200);
  const refused = await fromSheet(99);
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ ok: false, message: "Too many sign-in emails requested. Please wait an hour and try again." });
});
