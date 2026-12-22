import { byId, find } from "../../../../client/dom/find";
import { recentTime } from "../../../../core/comment-format";
import { isStopped, isWaiting, type Phase } from "../_playback";
import { ANNOUNCE_WAIT_MS, commentsLabel, countText, likeLabel, reelAnnouncement } from "../_reel-words";
import type { Reel } from "../_reel-list";

export function showPhase(phase: Phase): void {
  byId("reels-play").setAttribute("aria-label", isStopped(phase) ? "Play" : "Pause");
  byId("reels-play").hidden = phase === "failed";
  byId("reels-stopped").hidden = !isStopped(phase);
  byId("reels-spinner").hidden = !isWaiting(phase);
  byId("reels-failed").hidden = phase !== "failed";
}

export function showSound(isMuted: boolean): void {
  byId("reels-sound").setAttribute("aria-pressed", String(!isMuted));
}

let shownShare = 0;
export function showProgress(share: number): void {
  const bar = byId("reels-progress");
  // Going back to the start is a jump, not a slide backwards.
  bar.classList.toggle("moving", share > shownShare);
  shownShare = share;
  bar.style.setProperty("--played", share.toFixed(4));
}

export function showReel(reel: Reel, { isHost, saveHref }: { isHost: boolean; saveHref: string }): void {
  byId("reels-who").textContent = reel.name;
  byId("reels-when").textContent = recentTime(reel.at, Date.now());
  byId("reels-waiting").hidden = !reel.pending;
  byId("reels-delete").hidden = !(isHost || reel.mine);
  const shape = reel.width && reel.height ? reel.width / reel.height : 9 / 16;
  byId("reels-over").style.setProperty("--shape", shape.toFixed(4));

  const like = document.getElementById("reels-like");
  if (like) {
    like.setAttribute("aria-pressed", String(reel.liked));
    like.setAttribute("aria-label", likeLabel(reel.likes));
    find(like, ".n").textContent = countText(reel.likes);
  }
  const comment = document.getElementById("reels-comment");
  if (comment) {
    comment.setAttribute("aria-label", commentsLabel(reel.comments));
    find(comment, ".n").textContent = countText(reel.comments);
  }
  const report = document.getElementById("reels-report");
  if (report instanceof HTMLButtonElement) {
    report.hidden = reel.mine || reel.pending;
    report.disabled = reel.reported;
    report.setAttribute("aria-label", reel.reported ? "Reported" : "Report to host");
  }
  for (const id of ["reels-save", "reels-failed-save"]) {
    const link = byId(id, HTMLAnchorElement);
    link.href = saveHref;
    link.download = reel.saveName;
  }
}

export function showSteps(place: number, total: number): void {
  byId("reels-previous", HTMLButtonElement).disabled = place === 0;
  byId("reels-next", HTMLButtonElement).disabled = place >= total - 1;
}

let announceTimer: ReturnType<typeof setTimeout> | undefined;
export function announce(reel: Reel | null): void {
  clearTimeout(announceTimer);
  const status = byId("reels-announce");
  status.textContent = "";
  if (!reel) return;
  announceTimer = setTimeout(() => {
    status.textContent = reelAnnouncement(reel);
  }, ANNOUNCE_WAIT_MS);
}
