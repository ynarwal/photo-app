import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("the guest page keeps only pre-paint snippets inline and loads its own script before the viewer", async () => {
  const token = "e7".repeat(16);
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("t@example.com", "Inline", "2026-08-01", token, Date.now())
    .run();
  const res = await exports.default.fetch(`https://example.com/e/${token}?sort=oldest`, { headers: { cookie: "guest_name=Zoe" } });
  const html = await res.text();

  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
  for (const script of inline) expect(script.length).toBeLessThan(1000);
  expect(html).not.toContain("function selectAlbum");
  expect(html).not.toContain("function setView");

  const guestAt = html.indexOf('src="/assets/guest.');
  expect(guestAt).toBeGreaterThan(-1);
  expect(guestAt).toBeLessThan(html.indexOf('src="/assets/viewer.'));

  const config = /id="page-config" hidden data-config="([^"]*)"/.exec(html)![1]!.replaceAll("&#34;", '"').replaceAll("&quot;", '"');
  expect(JSON.parse(config)).toMatchObject({ token, guest: "Zoe", sort: "oldest", isHost: false, mine: false, by: "" });
});
