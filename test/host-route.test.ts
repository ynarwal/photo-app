import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import { openSignInLink } from "./open-sign-in-link";

const ORIGIN = "https://example.com";

afterEach(() => vi.restoreAllMocks());

async function signedInHostWithEvent(email: string) {
  const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  await exports.default.fetch(`${ORIGIN}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email }),
  });
  const link = JSON.parse(String(spy.mock.calls[0]![1]?.body)).text.match(/https:\/\/\S+/)[0] as string;
  vi.restoreAllMocks();
  const login = await openSignInLink(link);
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const created = await exports.default.fetch(`${ORIGIN}/host`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Routing party", date: "2026-06-01" }),
  });
  const id = created.headers.get("location")!.split("/").pop()!;
  return { cookie, id };
}

it("answers 404 to the owner for a path under their event that no handler serves", async () => {
  const { cookie, id } = await signedInHostWithEvent("route-unknown@example.com");

  const response = await exports.default.fetch(`${ORIGIN}/host/events/${id}/no-such-page`, { headers: { cookie } });

  expect(response.status).toBe(404);
});

it("never runs a POST-only host action on a GET", async () => {
  const { cookie, id } = await signedInHostWithEvent("route-get-revoke@example.com");
  const tokenBefore = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(id).first<string>("share_token");

  const response = await exports.default.fetch(`${ORIGIN}/host/events/${id}/revoke`, { headers: { cookie }, redirect: "manual" });

  expect(response.status).toBe(404);
  const tokenAfter = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(id).first<string>("share_token");
  expect(tokenAfter).toBe(tokenBefore);
});

it("serves a GET-only host page only to a GET", async () => {
  const { cookie, id } = await signedInHostWithEvent("route-post-qr@example.com");

  const get = await exports.default.fetch(`${ORIGIN}/host/events/${id}/qr.svg`, { headers: { cookie } });
  const post = await exports.default.fetch(`${ORIGIN}/host/events/${id}/qr.svg`, { method: "POST", headers: { cookie } });

  expect(get.status).toBe(200);
  expect(post.status).toBe(404);
});
