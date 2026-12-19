// The "Photos I'm in" tab: the selfie sheet, the check on this phone, and the photos it finds. Nothing about the face leaves the phone.

import { byId } from "../../../client/dom/find";
import { shareWork, type Helper } from "./_share-work";
import { isFound, placeBefore, progressText, selfieProblem } from "./_photos-im-in";
import { CheckerStopped, createFaceChecker, type FaceChecker } from "./dom/face-checker";
import { tileFor, visiblePhotoIds } from "./dom/event-photos";

const HASH = "#found";

const section = byId("found");
const tab = byId("found-tab", HTMLButtonElement);
const tabsNav = byId("tabs");
const start = byId("found-start");
const results = byId("found-results");
const progress = byId("found-progress");
const grid = byId("found-grid");
const none = byId("found-none");
const sheet = byId("selfie-sheet", HTMLDialogElement);
const sheetStatus = byId("selfie-status");
const takeSelfie = byId("selfie-take", HTMLButtonElement);
const selfieInput = byId("selfie-input", HTMLInputElement);

const { token = "", worker = "" } = section.dataset;

// Each check gets a number; a check whose number is no longer current has been stopped and changes nothing.
let current = 0;
let checkers: FaceChecker[] = [];
let optinSaved: Promise<boolean> | null = null;

function isOpen(): boolean {
  return document.body.classList.contains("found-open");
}

function openTab(): void {
  document.body.classList.add("found-open");
  for (const other of tabsNav.querySelectorAll(".tab")) other.setAttribute("aria-pressed", String(other === tab));
  history.replaceState(null, "", `${location.pathname}${location.search}${HASH}`);
}

function closeTab(): void {
  document.body.classList.remove("found-open");
  tab.setAttribute("aria-pressed", "false");
  if (location.hash === HASH) history.replaceState(null, "", location.pathname + location.search);
}

function openSheet(): void {
  sheetStatus.textContent = "";
  takeSelfie.disabled = false;
  sheet.showModal();
}

async function saveOptin(optin: boolean): Promise<boolean> {
  const response = await fetch(`/e/${token}/faces`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optin }) }).catch(() => null);
  const isSaved = response?.ok === true;
  const optinSwitch = document.getElementById("optin-switch");
  if (isSaved && optinSwitch instanceof HTMLInputElement) optinSwitch.checked = optin;
  return isSaved;
}

function stopCheck(): void {
  current++;
  for (const checker of checkers) checker.stop();
  checkers = [];
}

function emptyTab(): void {
  stopCheck();
  grid.replaceChildren();
  progress.textContent = "";
  none.hidden = true;
  results.hidden = true;
  start.hidden = false;
}

// The second checker starts late on purpose: by then the models are saved on the phone, so they download once.
function helper(run: number, checker: FaceChecker, getReady: () => Promise<unknown>, onScore: (id: string, score: number | null) => void): Helper {
  let ready: Promise<unknown> | null = null;
  return async (id) => {
    if (run !== current) return "stopped";
    try {
      ready ??= getReady();
      await ready;
      const { score } = await checker.checkPhoto(`/e/${token}/photos/${id}`);
      onScore(id, score);
    } catch (error) {
      if (error instanceof CheckerStopped || run !== current) return "stopped";
      onScore(id, null);
    }
    return "checked";
  };
}

async function checkEveryPhoto(run: number, file: File): Promise<void> {
  const [first, second] = checkers;
  if (!first || !second) return;
  const ids = await visiblePhotoIds(token);
  if (run !== current) return;
  const shown: string[] = [];
  const tiles: Promise<void>[] = [];
  let checked = 0;
  progress.textContent = progressText(checked, ids.length);
  const showTile = async (id: string) => {
    const tile = await tileFor(token, id);
    if (!tile || run !== current) return;
    const before = placeBefore(ids, shown, id);
    const beforeTile = before === null ? null : grid.querySelector(`button.open[data-id="${before}"]`)?.closest("figure") ?? null;
    grid.insertBefore(tile, beforeTile);
    shown.splice(before === null ? shown.length : shown.indexOf(before), 0, id);
  };
  const onScore = (id: string, score: number | null) => {
    if (run !== current) return;
    checked++;
    progress.textContent = progressText(checked, ids.length);
    if (score !== null && isFound(score)) tiles.push(showTile(id));
  };
  await shareWork(ids, [helper(run, first, async () => {}, onScore), helper(run, second, () => second.readSelfie(file), onScore)]);
  await Promise.all(tiles);
  if (run !== current) return;
  none.hidden = ids.length === 0 || grid.childElementCount > 0;
}

async function useSelfie(file: File): Promise<void> {
  const isSaved = await (optinSaved ?? saveOptin(true));
  optinSaved = null;
  if (!isSaved) {
    sheetStatus.textContent = "Couldn’t save your choice. Check your signal and try again.";
    return;
  }
  sheetStatus.textContent = "Getting ready. The first time downloads about 15 MB.";
  const first = createFaceChecker(worker);
  const fresh = [first, createFaceChecker(worker)];
  const { faces } = await first.readSelfie(file);
  const problem = selfieProblem(faces);
  if (problem) {
    for (const checker of fresh) checker.stop();
    sheetStatus.textContent = problem;
    return;
  }
  stopCheck();
  checkers = fresh;
  const run = current;
  grid.replaceChildren();
  none.hidden = true;
  progress.textContent = "Finding this event’s photos…";
  start.hidden = true;
  results.hidden = false;
  sheet.close();
  // A locked phone pauses the check.
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await checkEveryPhoto(run, file);
  } finally {
    await awake?.release();
  }
}

tab.addEventListener("click", () => {
  openTab();
  if (results.hidden) openSheet();
});
tabsNav.addEventListener("click", (e) => {
  const isOtherTab = e.target instanceof Element && e.target.closest(".tab:not(#found-tab)") !== null;
  if (isOtherTab) closeTab();
});
document.getElementById("pick")?.addEventListener("change", () => {
  if (isOpen()) tabsNav.querySelector<HTMLButtonElement>('.tab[data-album=""]')?.click();
});
byId("found-begin", HTMLButtonElement).addEventListener("click", openSheet);
byId("found-again", HTMLButtonElement).addEventListener("click", openSheet);
byId("found-off", HTMLButtonElement).addEventListener("click", () => {
  emptyTab();
  saveOptin(false);
});
document.getElementById("optin-switch")?.addEventListener("change", (e) => {
  const isTurnedOff = e.target instanceof HTMLInputElement && !e.target.checked;
  if (isTurnedOff) emptyTab();
});
grid.addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button.open") : null;
  if (button) document.dispatchEvent(new CustomEvent("open-photo", { detail: button }));
});
// Tapping is the opt-in. It is saved while the camera opens, since the camera needs the tap itself.
takeSelfie.addEventListener("click", () => {
  sheetStatus.textContent = "";
  optinSaved = saveOptin(true);
  selfieInput.click();
});
selfieInput.addEventListener("change", async () => {
  const file = selfieInput.files?.[0];
  if (!file) return;
  takeSelfie.disabled = true;
  try {
    await useSelfie(file);
  } catch (error) {
    const message = `It stopped: ${error instanceof Error ? error.message : "unknown error"}`;
    if (sheet.open) sheetStatus.textContent = message;
    else progress.textContent = message;
  } finally {
    selfieInput.value = "";
    takeSelfie.disabled = false;
  }
});
if (isOpen()) addEventListener("DOMContentLoaded", openTab);
