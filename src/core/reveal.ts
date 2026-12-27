import type { EventRow } from "./event";
import { eventHost } from "./host-session";
import { IS_PHOTO_SQL } from "./photos";
import { findRevealColumns } from "./queries";

export type Reveal = { mode: "now" } | { mode: "at"; at: number } | { mode: "never" };
export type RevealColumns = { reveal_mode: string; reveal_at: number | null };

export const REVEALED_SQL = "(reveal_mode = 'now' OR (reveal_mode = 'at' AND reveal_at <= ?))";

// A photo every guest may see once revealed: approved by the host and not held for an upgrade.
export const SHARED_SQL = `(approved = 1 AND held = 0 AND ${IS_PHOTO_SQL})`;

// The photo visibility rule, as SQL over `photos`. `everyone` and `guestId` are placeholders such as "?2":
// `everyone` is bound to 1 when the viewer may see other guests' photos, and `guestId` to the viewer's guest id.
export function ownPhotoSql(guestId: string): string {
  return `(guest_id = ${guestId} OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ${guestId}))`;
}

// The grid: shared photos, plus the viewer's own even while they wait for approval.
export function gridVisibleSql(everyone: string, guestId: string): string {
  return `(${IS_PHOTO_SQL} AND ((${SHARED_SQL} AND ${everyone} = 1) OR ${ownPhotoSql(guestId)}))`;
}

// The zip, slideshow and cover: the same, but only approved photos, own ones included.
export function approvedVisibleSql(everyone: string, guestId: string): string {
  return `(approved = 1 AND ${IS_PHOTO_SQL} AND ((${everyone} = 1 AND held = 0) OR ${ownPhotoSql(guestId)}))`;
}

// Other guests' shared photos: approved, not held, and not added or co-uploaded by this guest.
// `IS NOT` keeps photos with no guest id in, which `NOT (guest_id = ...)` would drop.
export function othersSharedSql(guestId: string): string {
  return `(${SHARED_SQL} AND guest_id IS NOT ${guestId} AND id NOT IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ${guestId}))`;
}

// An unreadable setting stays hidden rather than showing photos by mistake.
export function parseReveal(row: RevealColumns): Reveal {
  if (row.reveal_mode === "now") return { mode: "now" };
  if (row.reveal_mode === "at" && row.reveal_at !== null) return { mode: "at", at: row.reveal_at };
  return { mode: "never" };
}

export function isRevealed(reveal: Reveal, now = Date.now()): boolean {
  if (reveal.mode === "now") return true;
  if (reveal.mode === "never") return false;
  return reveal.at <= now;
}

export async function loadReveal(env: Env, eventId: number): Promise<Reveal> {
  const row = await findRevealColumns(env, eventId);
  return parseReveal(row ?? { reveal_mode: "never", reveal_at: null });
}

// True when this visitor may see photos other guests added: the host always, guests once the reveal time has passed.
export async function seesEveryone(request: Request, env: Env, event: EventRow & RevealColumns): Promise<boolean> {
  if (isRevealed(parseReveal(event))) return true;
  return (await eventHost(request, env, event)) !== null;
}
