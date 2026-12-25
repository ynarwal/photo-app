import { createHash, randomBytes } from "node:crypto";
import { type Browser, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

export type HostEvent = { host: Page; id: number; path: string };
type Wanted = { name: string; photos?: number; settings?: string; viewport?: { width: number; height: number } };

export async function signedInPage(browser: Browser, email: string, viewport = { width: 360, height: 740 }): Promise<Page> {
  const session = randomBytes(32).toString("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(session).digest("hex")}', '${email}', ${Date.now() + 30 * 86_400_000})`);
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: "session", value: session, url: BASE_URL }]);
  return context.newPage();
}

export function addPhoto(eventId: number, guest: string, at = Date.now()): string {
  const id = `edit-${randomBytes(8).toString("hex")}`;
  runSql(`INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES ('${id}', ${eventId}, '${guest}', 'image/jpeg', ${at})`);
  return id;
}

// Enough photos to scroll the page, without waiting for the browser to upload them.
export function addPhotosToEvent(path: string, count: number): void {
  const token = path.replace("/e/", "");
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
    INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT '${randomBytes(8).toString("hex")}-' || n.i, events.id, 'Cleo', 'image/jpeg', ${Date.now()} - n.i FROM events, n WHERE share_token = '${token}'`);
}

// An event of its own on a paid plan, and a page signed in as its host.
export async function hostEvent(browser: Browser, { name, photos = 0, settings = "name = name", viewport }: Wanted): Promise<HostEvent> {
  const token = randomBytes(16).toString("hex");
  const email = `${token}@example.com`;
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES ('${email}', '${name}', '2027-01-15', '${token}', ${Date.now()}, 'guests_25')`);
  const [found] = JSON.parse(runSql(`SELECT id FROM events WHERE share_token = '${token}'`)) as { results: { id: number }[] }[];
  const id = found?.results[0]?.id;
  if (id === undefined) throw new Error(`The event ${name} wasn't saved`);
  runSql(`UPDATE events SET ${settings} WHERE id = ${id}`);
  for (let i = 0; i < photos; i++) addPhoto(id, "Cleo", 1000 + i);
  return { host: await signedInPage(browser, email, viewport), id, path: `/e/${token}` };
}
