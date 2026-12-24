import { friendlyTime } from "../../../client/_reveal-time";

// Times are minutes after midnight on the day of the event, so the next morning is past 24 * 60.
export type Party = { revealAt: number; ownPhotos: number; othersAddedAt: number[] };

export type GuestView = {
  clock: string;
  partOfDay: string;
  isRevealed: boolean;
  lead: string;
  detail: string;
  count: number;
  faceDown: number;
  pile: string;
};

const MIDNIGHT = 24 * 60;
const EVENING = 17 * 60;
const NEXT_MORNING = MIDNIGHT + 5 * 60;

function at(minutes: number, day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
}

export function clockTime(minutes: number, day: Date): string {
  return at(minutes, day).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase();
}

function partOfDay(minutes: number): string {
  if (minutes < EVENING) return "In the afternoon";
  if (minutes < MIDNIGHT) return "In the evening";
  if (minutes < NEXT_MORNING) return "After midnight";
  return "The next morning";
}

function othersSoFar(count: number): string {
  if (count === 0) return "";
  return count === 1 ? " 1 photo from other guests so far." : ` ${count} photos from other guests so far.`;
}

function pileOf(faceDown: number, revealClock: string): string {
  return faceDown === 0 ? "Nobody else has added one yet" : `${faceDown} face down until ${revealClock}`;
}

export function guestView(minutes: number, { revealAt, ownPhotos, othersAddedAt }: Party, day: Date): GuestView {
  const isRevealed = minutes >= revealAt;
  const others = othersAddedAt.filter((addedAt) => addedAt <= minutes).length;
  return {
    clock: clockTime(minutes, day),
    partOfDay: partOfDay(minutes),
    isRevealed,
    lead: isRevealed ? "" : `Everyone’s photos appear ${friendlyTime(at(revealAt, day), at(minutes, day))}.`,
    detail: isRevealed ? "" : `You’ll see your own here until then.${othersSoFar(others)}`,
    count: isRevealed ? ownPhotos + others : ownPhotos,
    faceDown: isRevealed ? 0 : others,
    pile: isRevealed ? "Everyone’s photos are out" : pileOf(others, clockTime(revealAt, day)),
  };
}

export function revealNews(view: GuestView): string {
  if (view.isRevealed) return `${view.clock}. The guest now sees everyone’s photos, ${view.count} in all.`;
  return `${view.clock}. The guest sees only their own ${view.count} photos again.`;
}
