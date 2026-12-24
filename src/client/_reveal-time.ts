import { dayLabel } from "../core/comment-format";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const SOON_HOURS = 3;
const MAX_TIMER_MS = 2 ** 31 - 1;
const RELOAD_SLACK_MS = 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function friendlyTime(at: Date, now: Date): string {
  const minutesLeft = Math.ceil((at.getTime() - now.getTime()) / MINUTE_MS);
  if (minutesLeft > 0 && minutesLeft < 60) return minutesLeft === 1 ? "in 1 minute" : `in ${minutesLeft} minutes`;
  const hoursLeft = Math.round(minutesLeft / 60);
  if (minutesLeft >= 60 && hoursLeft <= SOON_HOURS) return hoursLeft === 1 ? "in 1 hour" : `in ${hoursLeft} hours`;
  const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase();
  const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  const isThisWeek = days > 1 && days < 7;
  if (isThisWeek) return `${at.toLocaleDateString("en-GB", { weekday: "long" })} at ${time}`;
  return `${dayLabel(at.getTime())} at ${time}`;
}

export function reloadWaitMs(at: number, now: number): number {
  const wait = at - now + RELOAD_SLACK_MS;
  if (wait <= 0) return 0;
  return Math.min(wait, MAX_TIMER_MS);
}
