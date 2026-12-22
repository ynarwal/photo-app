// The "Photos I'm in" tab: the selfie sheet, the check on this phone, and the photos it finds. Nothing about the face leaves the phone.
// The guest's face numbers and the check's progress are kept on the phone, so the check picks up where it stopped.

import { byId } from "../../../client/dom/find";
import { shareWork, type Helper } from "./_share-work";
import { addSelfie, canAddSelfie, isFound, placeBefore, progressText, resumeCheck, selfieProblem, uncheckedText, type SavedCheck } from "./_photos-im-in";
import { createCheckStore } from "./dom/check-store";
import { CheckerStopped, createFaceChecker, type FaceChecker } from "./dom/face-checker";
import { tileFor, tilesFor, visiblePhotoIds } from "./dom/event-photos";
import { isTabOpen, openTab, tab } from "./dom/found-tab";
import { onDownload, showDownload } from "./dom/found-download";

const section = byId("found");
const start = byId("found-start");
const results = byId("found-results");
const progress = byId("found-progress");
const grid = byId("found-grid");
const none = byId("found-none");
const more = byId("found-more");
const sheet = byId("selfie-sheet", HTMLDialogElement);
const sheetStatus = byId("selfie-status");
const takeSelfie = byId("selfie-take", HTMLButtonElement);
const selfieInput = byId("selfie-input", HTMLInputElement);

const { token = "", worker = "", event = "", opted = "" } = section.dataset;
const store = createCheckStore(Number(event));

// Each check gets a number; a check whose number is no longer current has been stopped and changes nothing.
let current = 0;
let running = -1;
let checkers: FaceChecker[] = [];
let optinSaved: Promise<boolean> | null = null;
// What this phone has for this event, or null before a selfie.
let kept: SavedCheck | null = null;
// Whether the open sheet adds a second selfie rather than starting again.
let adding = false;

function openSheet(toAdd: boolean): void {
  adding = toAdd;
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

// Turning it off deletes everything this phone kept for the event.
function emptyTab(): void {
  stopCheck();
  kept = null;
  more.hidden = true;
  void store.forget();
  grid.replaceChildren();
  refreshDownload();
  progress.textContent = "";
  none.hidden = true;
  results.hidden = true;
  start.hidden = false;
}

function showResults(): void {
  none.hidden = true;
  start.hidden = true;
  results.hidden = false;
}

function keep(check: SavedCheck): void {
  kept = check;
  more.hidden = !canAddSelfie(check);
  store.save(check);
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

function shownIds(): string[] {
  return [...grid.querySelectorAll<HTMLElement>("button.open")].map((button) => button.dataset.id ?? "");
}

// The button downloads exactly the photos the grid shows.
function refreshDownload(): void {
  showDownload(shownIds(), running !== -1 && running === current);
}

// Checks only the photos this check hasn't, saving after each one. firstReady settles once the first checker holds the face.
async function checkPhotos(run: number, check: SavedCheck, firstReady: Promise<unknown>): Promise<void> {
  const [first, second] = checkers;
  if (!first || !second) return;
  const ids = await visiblePhotoIds(token);
  if (run !== current) return;
  const { checked, found, toCheck } = resumeCheck(check, ids);
  const done = new Set(checked);
  const matched = new Set(found);
  const save = () => keep({ faces: check.faces, checked: [...done], found: ids.filter((id) => matched.has(id)) });
  save();
  for (const id of shownIds()) {
    if (!matched.has(id)) grid.querySelector(`button.open[data-id="${id}"]`)?.closest("figure")?.remove();
  }
  refreshDownload();
  const shown = shownIds();
  const tiles: Promise<void>[] = [];
  progress.textContent = progressText(done.size, ids.length);
  const showTile = async (id: string) => {
    const tile = await tileFor(token, id);
    if (!tile || run !== current) return;
    const before = placeBefore(ids, shown, id);
    const beforeTile = before === null ? null : grid.querySelector(`button.open[data-id="${before}"]`)?.closest("figure") ?? null;
    grid.insertBefore(tile, beforeTile);
    shown.splice(before === null ? shown.length : shown.indexOf(before), 0, id);
    refreshDownload();
  };
  // A photo that failed isn't saved as checked, so the next visit tries it again.
  const onScore = (id: string, score: number | null) => {
    if (run !== current || score === null) return;
    done.add(id);
    progress.textContent = progressText(done.size, ids.length);
    if (isFound(score)) {
      matched.add(id);
      tiles.push(showTile(id));
    }
    save();
  };
  const secondReady = () => firstReady.then(() => second.useFaces(check.faces));
  await shareWork(toCheck, [helper(run, first, () => firstReady, onScore), helper(run, second, secondReady, onScore)]);
  await Promise.all(tiles);
  if (run !== current) return;
  const unchecked = ids.length - done.size;
  if (unchecked > 0) progress.textContent = uncheckedText(unchecked);
  none.hidden = ids.length === 0 || unchecked > 0 || grid.childElementCount > 0;
}

// A locked phone pauses the check.
async function runCheck(run: number, check: SavedCheck, firstReady: Promise<unknown>): Promise<void> {
  running = run;
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await checkPhotos(run, check, firstReady);
  } finally {
    if (running === run) running = -1;
    if (run === current) refreshDownload();
    await awake?.release();
  }
}

// Shows the photos found before straight away, then checks only the ones not checked yet.
async function carryOn(check: SavedCheck, first = createFaceChecker(worker)): Promise<void> {
  const isRunning = running === current;
  if (isRunning) return;
  stopCheck();
  const run = current;
  running = run;
  checkers = [first, createFaceChecker(worker)];
  const firstReady = first.useFaces(check.faces);
  firstReady.catch(() => {});
  showResults();
  progress.textContent = "Looking for new photos…";
  const tiles = await tilesFor(token, check.found);
  if (run !== current) return;
  grid.replaceChildren(...tiles);
  refreshDownload();
  await runCheck(run, check, firstReady);
}

async function resumeKept(): Promise<void> {
  if (!kept) return;
  try {
    await carryOn(kept);
  } catch (error) {
    progress.textContent = `It stopped: ${error instanceof Error ? error.message : "unknown error"}`;
  }
}

// A guest who turned it off since keeps nothing here.
async function restore(): Promise<void> {
  if (opted !== "true") {
    await store.forget();
    return;
  }
  kept = await store.read();
  more.hidden = kept === null || !canAddSelfie(kept);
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
  const { faces, face } = await first.readSelfie(file);
  const problem = selfieProblem(faces);
  if (problem || !face) {
    for (const checker of fresh) checker.stop();
    sheetStatus.textContent = problem ?? selfieProblem(0);
    return;
  }
  const isSecond = adding && kept !== null && canAddSelfie(kept);
  if (isSecond && kept) {
    const check = addSelfie(kept, face);
    stopCheck();
    keep(check);
    sheet.close();
    await carryOn(check, first);
    return;
  }
  stopCheck();
  checkers = fresh;
  const check: SavedCheck = { faces: [face], checked: [], found: [] };
  keep(check);
  grid.replaceChildren();
  refreshDownload();
  progress.textContent = "Finding this event’s photos…";
  showResults();
  sheet.close();
  await runCheck(current, check, Promise.resolve());
}

const restored = restore();

tab.addEventListener("click", async () => {
  openTab();
  await restored;
  if (kept) await resumeKept();
  else if (results.hidden) openSheet(false);
});
byId("found-begin", HTMLButtonElement).addEventListener("click", () => openSheet(false));
byId("found-again", HTMLButtonElement).addEventListener("click", () => openSheet(false));
byId("found-add", HTMLButtonElement).addEventListener("click", () => openSheet(true));
byId("found-off", HTMLButtonElement).addEventListener("click", () => {
  emptyTab();
  saveOptin(false);
});
document.getElementById("optin-switch")?.addEventListener("change", (e) => {
  const isTurnedOff = e.target instanceof HTMLInputElement && !e.target.checked;
  if (isTurnedOff) emptyTab();
});
onDownload(refreshDownload);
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
if (isTabOpen()) addEventListener("DOMContentLoaded", openTab);
void restored.then(() => {
  if (isTabOpen()) void resumeKept();
});
