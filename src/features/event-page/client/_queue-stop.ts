// When the server turns a photo away for a reason every later photo would meet too, the rest of the queue stops instead of being sent.

type Refusal = { limited?: boolean; full?: boolean; notStarted?: boolean };
type Queued = { state: string; clip: object | null };

// The photos that haven't left the phone yet. Those already on their way get their own answer, and videos have their own lane.
export function heldBack<T extends Queued>({ limited, full, notStarted }: Refusal, unsent: T[]): T[] {
  const stopsEveryPhoto = Boolean(limited || full || notStarted);
  if (!stopsEveryPhoto) return [];
  return unsent.filter(({ state, clip }) => clip === null && (state === "waiting" || state === "retrying"));
}
