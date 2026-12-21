import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "d".repeat(32);
const ANN = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

const cookieOf = (name: string, guestId: string) => `guest_name=${name}; guest_id_${TOKEN}=${guestId}`;

async function pageConfig(name: string, guestId: string): Promise<{ canHintShutter: boolean }> {
  const html = await (await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`, { headers: { cookie: cookieOf(name, guestId) } })).text();
  const attribute = /id="page-config" hidden data-config="([^"]*)"/.exec(html)![1]!;
  return JSON.parse(attribute.replaceAll("&#34;", '"').replaceAll("&quot;", '"'));
}

it("hints at the add button only for a guest who hasn't added a photo yet", async () => {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Party", "2026-06-01", TOKEN, Date.now())
    .run();
  const body = new FormData();
  body.append("original", new File([new Uint8Array([1, 0, 0, 0, 0, 0, 0])], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([new Uint8Array(3)], "a.jpg", { type: "image/jpeg" }));
  const uploaded = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie: cookieOf("Ann", ANN) } });
  expect(uploaded.ok).toBe(true);

  expect((await pageConfig("Ann", ANN)).canHintShutter).toBe(false);
  expect((await pageConfig("Bob", BOB)).canHintShutter).toBe(true);
});
