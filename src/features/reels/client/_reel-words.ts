import { spokenClipLength } from "../../../core/clip-words";

export const ANNOUNCE_WAIT_MS = 500;

const COUNT_FORMAT = new Intl.NumberFormat("en");

export function countText(count: number): string {
  return COUNT_FORMAT.format(count);
}

export function reelAnnouncement({ name, ms }: { name: string; ms: number }): string {
  return `Video by ${name}, ${spokenClipLength(ms)}`;
}

export function likeLabel(count: number): string {
  return `Like, ${countText(count)} ${count === 1 ? "like" : "likes"}`;
}

export function commentsLabel(count: number): string {
  return `Comments, ${countText(count)}`;
}

export function deleteQuestion(isHost: boolean): string {
  return isHost ? "Delete this video for everyone? This can’t be undone." : "Delete your video? This can’t be undone.";
}
