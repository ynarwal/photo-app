import { byId } from "../../../../client/dom/find";
import type { WaitingPhoto } from "../_new-photo-check";

type BeforeStart = "trying" | "waiting";
type Listing = { photos: WaitingPhoto[]; after: string; beforeStart?: BeforeStart };

// The photos newer than `after`, or null when there was no answer.
export async function fetchListing(token: string, after: string): Promise<Listing | null> {
  const query = after === "" ? "" : "?after=" + encodeURIComponent(after);
  const res = await fetch(`/e/${token}/slideshow/photos${query}`).catch(() => null);
  return res?.ok ? res.json() : null;
}

// A guest may keep the page open while others use up the photos to try the event out, or until it starts.
export function showStartStage(stage: BeforeStart | "started"): void {
  const startDate = document.querySelector<HTMLElement>("#before-start[data-live]");
  const tryOut = document.getElementById("try-out");
  if (!startDate || !tryOut) return;
  const isWaiting = stage === "waiting";
  startDate.hidden = !isWaiting;
  tryOut.hidden = stage !== "trying";
  byId("add").hidden = isWaiting;
  byId("camera").hidden = isWaiting;
}
