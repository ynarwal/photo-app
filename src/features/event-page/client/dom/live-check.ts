import { byId } from "../../../../client/dom/find";
import type { WaitingPhoto } from "../_new-photo-check";

type Listing = { photos: WaitingPhoto[]; after: string; isBeforeStart?: boolean };

// The photos newer than `after`, or null when there was no answer.
export async function fetchListing(token: string, after: string): Promise<Listing | null> {
  const query = after === "" ? "" : "?after=" + encodeURIComponent(after);
  const res = await fetch(`/e/${token}/slideshow/photos${query}`).catch(() => null);
  return res?.ok ? res.json() : null;
}

// A guest may keep the page open from before the event until it starts, so its start date gives way to the buttons without a reload.
export function openUploads(): void {
  const startDate = document.querySelector("#before-start[data-opens]");
  if (!startDate) return;
  startDate.remove();
  byId("add").hidden = false;
  byId("camera").hidden = false;
}
