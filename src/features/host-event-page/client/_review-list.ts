const DONE_WORDS = { approve: "Approved", keep: "Kept", delete: "Deleted" };

type Verb = keyof typeof DONE_WORDS;
export type Review = { row: string; verb: Verb };

const isVerb = (word: string): word is Verb => Object.hasOwn(DONE_WORDS, word);

// `/host/events/7/review/<photo>/approve` is about the row `review/<photo>`.
export function reviewAt(pathname: string): Review | null {
  const [, list, photo, verb] = /^\/host\/events\/\d+\/(review|reports)\/([^/]+)\/([a-z]+)$/.exec(pathname) ?? [];
  if (!list || !photo || !verb || !isVerb(verb)) return null;
  return { row: `${list}/${photo}`, verb };
}

// The rows after the one at this place, then the ones before it. Every row in order when it isn't in the list.
export function nearestFirst<T>(rows: readonly T[], at: number): T[] {
  return [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0)).reverse()];
}

export function withCount(heading: string, count: number): string {
  return heading.replace(/\([^()]*\)$/, `(${count.toLocaleString("en")})`);
}

export function doneMessage(verb: Verb, left: number): string {
  return left === 0 ? `${DONE_WORDS[verb]}. Nothing left to review.` : DONE_WORDS[verb];
}

const LOOK_MS = 250;
const DOUBLE_TAP_MS = 500;

// How long a photo that has just moved under the finger waits before it can be approved.
export function settleTime(sincePressMs: number): number {
  return Math.max(LOOK_MS, DOUBLE_TAP_MS - sincePressMs);
}
