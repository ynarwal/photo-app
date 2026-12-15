import type { EventRow } from "./event";
import { eventHost } from "./host-session";
import { findRevealColumns } from "./queries";

export type Reveal = { mode: "now" } | { mode: "at"; at: number } | { mode: "never" };
export type RevealColumns = { reveal_mode: string; reveal_at: number | null };

export const REVEALED_SQL = "(reveal_mode = 'now' OR (reveal_mode = 'at' AND reveal_at <= ?))";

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
