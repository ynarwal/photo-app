// Three video elements are shared by every clip. Each entry is the id of the clip its element holds.
export type Held = readonly (string | null)[];

// The element for a clip: the one already holding it, else an empty one, else one whose clip isn't worth keeping.
export function pickPlayer(held: Held, id: string, keep: readonly string[]): number {
  const holding = held.indexOf(id);
  if (holding !== -1) return holding;
  const empty = held.indexOf(null);
  if (empty !== -1) return empty;
  return Math.max(0, held.findIndex((other) => other !== null && !keep.includes(other)));
}

export function playersToEmpty(held: Held, keep: readonly string[]): number[] {
  return held.flatMap((id, index) => (id !== null && !keep.includes(id) ? [index] : []));
}

type Connection = { saveData?: boolean; effectiveType?: string };

export function mayPreload(connection: Connection | undefined): boolean {
  if (!connection) return true;
  const isSlow = connection.effectiveType === "slow-2g" || connection.effectiveType === "2g";
  return connection.saveData !== true && !isSlow;
}
