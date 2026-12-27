import { IS_PHOTO_SQL } from "../../core/photos";
import type { Theme } from "../../core/theme";
import type { NewFile, SavedTheme, SiteCard, SiteDetails, SiteEvent, SiteHostname } from "./site-details";

type Row = Record<string, unknown>;

function text(row: Row, column: string): string {
  const value = row[column];
  if (typeof value !== "string") throw new Error(`A company's ${column} is not text`);
  return value;
}

function number(row: Row, column: string): number {
  const value = row[column];
  if (typeof value !== "number") throw new Error(`A company's ${column} is not a number`);
  return value;
}

function siteCard(row: Row): SiteCard {
  return {
    id: number(row, "id"),
    name: text(row, "name"),
    hostname: row["hostname"] === null ? null : text(row, "hostname"),
    members: number(row, "members"),
    events: number(row, "events"),
    paid_events: number(row, "paid_events"),
    theme: row["theme"] === null ? null : text(row, "theme"),
  };
}

function siteHostname(row: Row): SiteHostname {
  return { hostname: text(row, "hostname"), is_primary: number(row, "is_primary") };
}

function savedTheme(row: Row): SavedTheme {
  return { version: number(row, "version"), theme: text(row, "theme"), created_at: number(row, "created_at") };
}

function siteEvent(row: Row): SiteEvent {
  return {
    id: number(row, "id"),
    name: text(row, "name"),
    event_date: text(row, "event_date"),
    host_email: text(row, "host_email"),
    plan: text(row, "plan"),
    expires_at: row["expires_at"] === null ? null : number(row, "expires_at"),
    photos: number(row, "photos"),
  };
}

export async function findSites(env: Env): Promise<SiteCard[]> {
  const sites = await env.DB.prepare(
    `SELECT id, name,
      (SELECT hostname FROM site_hostnames WHERE site_id = sites.id AND is_primary = 1) AS hostname,
      (SELECT COUNT(*) FROM site_members WHERE site_id = sites.id) AS members,
      (SELECT COUNT(*) FROM events WHERE site_id = sites.id) AS events,
      (SELECT COUNT(*) FROM events WHERE site_id = sites.id AND plan != 'free') AS paid_events,
      (SELECT theme FROM site_themes WHERE site_id = sites.id ORDER BY version DESC LIMIT 1) AS theme
    FROM sites ORDER BY name COLLATE NOCASE, id`,
  ).all();
  return sites.results.map(siteCard);
}

export async function findSite(env: Env, id: number): Promise<SiteDetails | null> {
  const site = await env.DB.prepare("SELECT id, name, created_at FROM sites WHERE id = ?").bind(id).first();
  if (!site) return null;
  const [hostnames, members, themes, events] = await Promise.all([
    env.DB.prepare("SELECT hostname, is_primary FROM site_hostnames WHERE site_id = ? ORDER BY is_primary DESC, hostname").bind(id).all(),
    env.DB.prepare("SELECT email FROM site_members WHERE site_id = ? ORDER BY email").bind(id).all(),
    env.DB.prepare("SELECT version, theme, created_at FROM site_themes WHERE site_id = ? ORDER BY version DESC").bind(id).all(),
    env.DB.prepare(
      `SELECT id, name, event_date, host_email, plan, expires_at, (SELECT COUNT(*) FROM photos WHERE event_id = events.id AND ${IS_PHOTO_SQL}) AS photos FROM events WHERE site_id = ? ORDER BY event_date DESC, id DESC`,
    )
      .bind(id)
      .all(),
  ]);
  return {
    id,
    name: text(site, "name"),
    created_at: number(site, "created_at"),
    hostnames: hostnames.results.map(siteHostname),
    members: members.results.map((row) => text(row, "email")),
    themes: themes.results.map(savedTheme),
    events: events.results.map(siteEvent),
  };
}

export async function isNameTaken(env: Env, name: string, exceptId: number | null = null): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS taken FROM sites WHERE name = ? AND id IS NOT ?").bind(name, exceptId).first();
  return row !== null;
}

export async function hostnameOwner(env: Env, hostname: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT sites.name FROM site_hostnames JOIN sites ON sites.id = site_hostnames.site_id WHERE hostname = ?").bind(hostname).first();
  return row ? text(row, "name") : null;
}

export async function insertSite(env: Env, name: string, hostname: string): Promise<number> {
  const [created] = await env.DB.batch<Row>([
    env.DB.prepare("INSERT INTO sites (name, created_at) VALUES (?, ?) RETURNING id").bind(name, Date.now()),
    env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, last_insert_rowid(), 1)").bind(hostname),
  ]);
  const site = created?.results[0];
  if (!site) throw new Error("Creating a company returned no id");
  return number(site, "id");
}

export async function renameSite(env: Env, id: number, name: string): Promise<void> {
  await env.DB.prepare("UPDATE sites SET name = ? WHERE id = ?").bind(name, id).run();
}

// A company with no address yet uses its first one for guest links.
export async function addHostname(env: Env, id: number, hostname: string): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?1, ?2, NOT EXISTS (SELECT 1 FROM site_hostnames WHERE site_id = ?2 AND is_primary = 1))",
  )
    .bind(hostname, id)
    .run();
}

// The old primary stays as another address, so links already printed keep working. Demoted first, since a site has at most one.
export async function makePrimary(env: Env, id: number, hostname: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("UPDATE site_hostnames SET is_primary = 0 WHERE site_id = ?1 AND is_primary = 1 AND EXISTS (SELECT 1 FROM site_hostnames WHERE site_id = ?1 AND hostname = ?2)").bind(id, hostname),
    env.DB.prepare("UPDATE site_hostnames SET is_primary = 1 WHERE site_id = ? AND hostname = ?").bind(id, hostname),
  ]);
}

// Never the primary, since guest links would have no address.
export async function removeHostname(env: Env, id: number, hostname: string): Promise<void> {
  await env.DB.prepare("DELETE FROM site_hostnames WHERE site_id = ? AND hostname = ? AND is_primary = 0").bind(id, hostname).run();
}

export async function addMember(env: Env, id: number, email: string): Promise<void> {
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(id, email, Date.now()).run();
}

export async function removeMember(env: Env, id: number, email: string): Promise<void> {
  await env.DB.prepare("DELETE FROM site_members WHERE site_id = ? AND email = ?").bind(id, email).run();
}

// The files go up first, so the live theme never names one that isn't there.
export async function saveTheme(env: Env, id: number, theme: Theme, files: NewFile[]): Promise<void> {
  await Promise.all(files.map(({ file, contentType, bytes }) => env.PHOTOS.put(`sites/${id}/${file}`, bytes, { httpMetadata: { contentType } })));
  await env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) SELECT ?1, COALESCE(MAX(version), 0) + 1, ?2, ?3 FROM site_themes WHERE site_id = ?1")
    .bind(id, JSON.stringify(theme), Date.now())
    .run();
}

export function readThemeFile(env: Env, id: number, file: string): Promise<R2ObjectBody | null> {
  return env.PHOTOS.get(`sites/${id}/${file}`);
}
