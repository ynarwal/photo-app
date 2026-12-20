import type { Turn } from "../protocol";

function size(turns: Turn[]): number {
  return JSON.stringify(turns).length;
}

// Cuts only where the host spoke, so a tool call is never parted from its result.
export function recentTurns(turns: Turn[], maxSize: number): Turn[] {
  let recent = turns;
  while (size(recent) > maxSize) {
    const nextAsk = recent.findIndex((turn, i) => i > 0 && turn.role === "user");
    if (nextAsk === -1) return recent;
    recent = recent.slice(nextAsk);
  }
  return recent;
}

type Handoff = { path: string; turns: Turn[] };

export function packHandoff(path: string, turns: Turn[]): string {
  const handoff: Handoff = { path, turns };
  return JSON.stringify(handoff);
}

// The conversation that created the event at this path, or null when it belongs to another page.
export function unpackHandoff(saved: string | null, path: string): Turn[] | null {
  if (saved === null) return null;
  const handoff: Handoff = JSON.parse(saved);
  return handoff.path === path ? handoff.turns : null;
}
