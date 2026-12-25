import { afterCheck, CHECK_EVERY_MS } from "./_payment-confirming";
import { fetchPage } from "./dom/fetch-page";

const note = document.querySelector<HTMLElement>("#payment-confirming, #pack-confirming");

function askToReload(waiting: HTMLElement): void {
  const reload = document.createElement("a");
  reload.href = location.href;
  reload.textContent = "Reload";
  waiting.append(" This is taking longer than usual. ", reload, " this page in a minute to check again.");
}

async function check(waiting: HTMLElement, checksMade: number): Promise<void> {
  const next = afterCheck(await fetchPage(location.href), waiting.id, checksMade);
  if (next === "reload") return location.reload();
  if (next === "ask-to-reload") return askToReload(waiting);
  setTimeout(() => void check(waiting, checksMade + 1), CHECK_EVERY_MS);
}

if (note) setTimeout(() => void check(note, 1), CHECK_EVERY_MS);
