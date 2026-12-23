import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const HOST = "settings-descriptions@example.com";

async function signIn(): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tok-descriptions"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  return "session=tok-descriptions";
}

it("says under every setting what it does, on free and paid events", async () => {
  const cookie = await signIn();
  for (const plan of ["free", "guests_100"]) {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2027-01-15', ?, ?, ?) RETURNING id")
      .bind(HOST, crypto.randomUUID().replaceAll("-", ""), Date.now(), plan)
      .first<{ id: number }>();
    for (const [path, fewest] of [["guest-page", 2], ["settings", 6]] as const) {
      const html = await (await exports.default.fetch(`https://example.com/host/events/${event!.id}/${path}`, { headers: { cookie } })).text();
      const rows = html.match(/<button[^>]*class="secondary setting-row[^>]*>.*?<\/button>/gs) ?? [];
      expect(rows.length, `${plan} ${path}`).toBeGreaterThanOrEqual(fewest);
      for (const row of rows) expect(row, `${plan} ${path}`).toMatch(/<span class="hint">[^<]{10,}<\/span>/);
    }
  }
});
