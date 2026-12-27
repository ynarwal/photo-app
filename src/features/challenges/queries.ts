import { IS_PHOTO_SQL } from "../../core/photos";
import { gridVisibleSql, ownPhotoSql } from "../../core/reveal";
import type { Challenge, HostChallenge } from "./views";

export type Direction = "up" | "down";
type Album = { id: number; position: number | null };
type StoredChallenge = { id: number; position: number };

// Counts every album in one pass over the photos, and skips that pass when the event has no challenges.
export function challengesStatement(env: Env, eventId: number, gid: string, everyone: boolean): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT albums.id, albums.name, COALESCE(filed.photos, 0) AS photos, COALESCE(filed.done, 0) AS done
    FROM albums LEFT JOIN (
      SELECT album_id, SUM(${gridVisibleSql("?3", "?1")}) AS photos, MAX(${ownPhotoSql("?1")}) AS done
      FROM photos WHERE event_id = ?2 AND album_id IS NOT NULL AND ${IS_PHOTO_SQL} AND EXISTS (SELECT 1 FROM albums WHERE event_id = ?2 AND challenge_position IS NOT NULL)
      GROUP BY album_id
    ) AS filed ON filed.album_id = albums.id
    WHERE albums.event_id = ?2 AND albums.challenge_position IS NOT NULL ORDER BY albums.challenge_position`,
  ).bind(gid, eventId, everyone ? 1 : 0);
}

function toChallenge(row: unknown): Challenge {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "name" in row && "done" in row && "photos" in row;
  if (!hasColumns) throw new Error("A guest's challenge row is missing a column");
  const { id, name, done, photos } = row;
  const hasTypes = typeof id === "number" && typeof name === "string" && typeof done === "number" && typeof photos === "number";
  if (!hasTypes) throw new Error("A guest's challenge row has a column of the wrong type");
  return { id, name, done, photos };
}

export function guestChallenges(result: D1Result): Challenge[] {
  return result.results.map(toChallenge);
}

export function hostChallengesStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? AND challenge_position IS NOT NULL ORDER BY challenge_position").bind(eventId);
}

function toHostChallenge(row: unknown): HostChallenge {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "name" in row;
  if (!hasColumns) throw new Error("A host's challenge row is missing a column");
  const { id, name } = row;
  const hasTypes = typeof id === "number" && typeof name === "string";
  if (!hasTypes) throw new Error("A host's challenge row has a column of the wrong type");
  return { id, name };
}

export function hostChallenges(result: D1Result): HostChallenge[] {
  return result.results.map(toHostChallenge);
}

export async function eventChallenges(env: Env, eventId: number): Promise<HostChallenge[]> {
  return hostChallenges(await hostChallengesStatement(env, eventId).all());
}

export function findAlbumByName(env: Env, eventId: number, name: string): Promise<Album | null> {
  return env.DB.prepare("SELECT id, challenge_position AS position FROM albums WHERE event_id = ? AND lower(name) = lower(?) ORDER BY id LIMIT 1")
    .bind(eventId, name)
    .first<Album>();
}

export async function challengeCount(env: Env, eventId: number): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM albums WHERE event_id = ? AND challenge_position IS NOT NULL").bind(eventId).first<{ n: number }>();
  return row!.n;
}

const NEXT_POSITION = "(SELECT COALESCE(MAX(challenge_position), 0) + 1 FROM albums WHERE event_id = ?)";

export async function makeAlbumAChallenge(env: Env, eventId: number, albumId: number): Promise<void> {
  await env.DB.prepare(`UPDATE albums SET challenge_position = ${NEXT_POSITION} WHERE id = ? AND event_id = ?`).bind(eventId, albumId, eventId).run();
}

export async function insertChallenge(env: Env, eventId: number, name: string): Promise<void> {
  await env.DB.prepare(`INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (?, ?, ?, ${NEXT_POSITION})`)
    .bind(eventId, name, Date.now(), eventId)
    .run();
}

export function findChallenge(env: Env, eventId: number, albumId: string): Promise<StoredChallenge | null> {
  return env.DB.prepare("SELECT id, challenge_position AS position FROM albums WHERE id = ? AND event_id = ? AND challenge_position IS NOT NULL")
    .bind(albumId, eventId)
    .first<StoredChallenge>();
}

export async function removeChallenge(env: Env, challenge: StoredChallenge): Promise<void> {
  // An album that already holds photos stays as a plain album, so guests' photos stay sorted.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM albums WHERE id = ? AND NOT EXISTS (SELECT 1 FROM photos WHERE album_id = albums.id)").bind(challenge.id),
    env.DB.prepare("UPDATE albums SET challenge_position = NULL WHERE id = ?").bind(challenge.id),
  ]);
}

export async function moveChallenge(env: Env, eventId: number, challenge: StoredChallenge, direction: Direction): Promise<void> {
  const neighbour = await env.DB.prepare(
    direction === "up"
      ? "SELECT id, challenge_position AS position FROM albums WHERE event_id = ? AND challenge_position < ? ORDER BY challenge_position DESC LIMIT 1"
      : "SELECT id, challenge_position AS position FROM albums WHERE event_id = ? AND challenge_position > ? ORDER BY challenge_position ASC LIMIT 1",
  )
    .bind(eventId, challenge.position)
    .first<StoredChallenge>();
  if (!neighbour) return;
  await env.DB.batch([
    env.DB.prepare("UPDATE albums SET challenge_position = ? WHERE id = ?").bind(neighbour.position, challenge.id),
    env.DB.prepare("UPDATE albums SET challenge_position = ? WHERE id = ?").bind(challenge.position, neighbour.id),
  ]);
}
