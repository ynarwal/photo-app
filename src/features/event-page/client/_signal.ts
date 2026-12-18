// What an upload does about the phone's signal: which photos wait for it, and which start again when it returns.

type Unsent = { state: string; refused?: boolean; limited?: boolean };

// The server already answered for a refused photo, and a photo over the hourly limit has its own timer.
export function startsAgain({ state, refused, limited }: Unsent): boolean {
  return state === "failed" && !refused && !limited;
}

export type Signal = { isOnline: boolean; isConnectionLost: boolean; pending: number; restartable: number };

export function waitingForSignal({ isOnline, isConnectionLost, pending, restartable }: Signal): number {
  if (!isOnline) return pending + restartable;
  return isConnectionLost ? pending : 0;
}
