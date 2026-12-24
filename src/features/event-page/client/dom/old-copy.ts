import { isOldCopy } from "../../../../client/_history-visit";
import { find } from "../../../../client/dom/find";
import { historyVisit } from "../../../../client/dom/history-visit";
import { fromServer } from "../../../../client/dom/server-html";
import { fetchView } from "./grid-view";
import { pressTab } from "./tab-bar";

export type Guest = { guest: string; ownCount: number };

type OldCopyHost = {
  token: string;
  tabs: HTMLElement[];
  meButton: HTMLElement;
  // Whether the guest's saved view or an album is loading the grid already.
  loadsOwnGrid: boolean;
  guestNow(): Guest;
  showGuest(guest: Guest): void;
  loadGrid(): Promise<unknown>;
};

const REFRESH_TIMEOUT_MS = 30_000;

async function refreshGuest(host: OldCopyHost): Promise<void> {
  const { token, meButton, guestNow, showGuest } = host;
  const before = guestNow();
  const answer = await fetchView(new URL(`/e/${token}`, location.href), AbortSignal.timeout(REFRESH_TIMEOUT_MS));
  const now = guestNow();
  const hasChangedMeanwhile = now.guest !== before.guest || now.ownCount !== before.ownCount;
  if (hasChangedMeanwhile) return refreshGuest(host);
  if (answer.kind !== "loaded") return;
  const page = fromServer(answer.html);
  const fresh: Guest = JSON.parse(find(page, "#page-config").dataset.config ?? "{}");
  if (!fresh.guest) return;
  meButton.replaceChildren(...find(page, "#me").childNodes);
  showGuest(fresh);
}

async function refreshGrid({ tabs, loadsOwnGrid, loadGrid }: OldCopyHost): Promise<void> {
  if (loadsOwnGrid) return;
  await loadGrid();
  const isOtherSectionOpen = document.querySelector('#tabs .tab:not([data-album])[aria-pressed="true"]') !== null;
  if (isOtherSectionOpen) pressTab(tabs, "none");
}

// Null when the page is up to date, else resolves once its grid is. With no signal the old copy stays, which beats no page at all.
export function refreshOldCopy(host: OldCopyHost): Promise<void> | null {
  if (!isOldCopy(historyVisit()) || !navigator.onLine) return null;
  void refreshGuest(host);
  return refreshGrid(host);
}
