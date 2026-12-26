import type { EventRow, Plan } from "./event";

// An event as an earlier request saw it. It says what to start reading, never who may see it: that is checked on every request.
export type SeenEvent = EventRow & { plan: Plan; reveal_mode: string; reveal_at: number | null; just_me: number; likes_enabled: number; comments_enabled: number; photos_so_far: number | null };

const SEEN_EVENTS = new Map<string, SeenEvent>();
const REMEMBERED_EVENTS = 1000;

export function seenEvent(token: string): SeenEvent | undefined {
  return SEEN_EVENTS.get(token);
}

export function rememberEvent(token: string, event: SeenEvent): void {
  SEEN_EVENTS.delete(token);
  const oldest = SEEN_EVENTS.size >= REMEMBERED_EVENTS ? SEEN_EVENTS.keys().next().value : undefined;
  if (oldest !== undefined) SEEN_EVENTS.delete(oldest);
  SEEN_EVENTS.set(token, event);
}

// What a feature starts reading for a GET of `path`, the part after /e/<token>.
export type EarlyStart = { path: string; start: (request: Request, env: Env, event: SeenEvent) => void };

// A read that can start beside the event's access check. `load` uses the started one only when its arguments are exactly the same,
// so a changed event or another visitor is read afresh.
export function earlyRead<Args extends unknown[], Result>(read: (env: Env, ...args: Args) => Promise<Result>, keyOf: (...args: Args) => string = (...args) => JSON.stringify(args)) {
  const started = new WeakMap<Env, { key: string; result: Promise<Result> }>();
  return {
    start(env: Env, ...args: Args): void {
      const result = read(env, ...args);
      result.catch(() => {});
      started.set(env, { key: keyOf(...args), result });
    },
    load(env: Env, ...args: Args): Promise<Result> {
      const early = started.get(env);
      started.delete(env);
      return early?.key === keyOf(...args) ? early.result : read(env, ...args);
    },
  };
}
