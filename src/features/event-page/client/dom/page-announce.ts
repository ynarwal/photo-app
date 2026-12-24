import { byId } from "../../../../client/dom/find";
import { ANNOUNCE_WAIT_MS } from "../_media-words";

let timer: ReturnType<typeof setTimeout> | undefined;

// Emptied first and filled after a moment, so the same words are read out again and focus moving doesn't cut them off.
export function announceOnPage(words: string): void {
  const region = byId("page-announce");
  region.textContent = "";
  clearTimeout(timer);
  timer = setTimeout(() => { region.textContent = words; }, ANNOUNCE_WAIT_MS);
}
