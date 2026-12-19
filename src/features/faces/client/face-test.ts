// The host's face test page: a selfie, a check of every photo in the event, and how well it did.

import { MATCH_SCORE } from "./_matcher";
import { shareWork, type Helper } from "./_share-work";
import { isMatch, resultRows, resultText, type CheckedPhoto, type TestRun } from "./_tally";
import { CheckerStopped, createFaceChecker, type FaceChecker } from "./dom/face-checker";

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`The page has no #${id}.`);
  return found;
}

const page = element("face-test", HTMLElement);
const takeSelfie = element("take-selfie", HTMLButtonElement);
const selfie = element("selfie", HTMLInputElement);
const status = element("face-status", HTMLElement);
const results = element("face-results", HTMLElement);
const numbers = element("face-numbers", HTMLElement);
const matchScore = element("match-score", HTMLInputElement);
const matchScoreValue = element("match-score-value", HTMLElement);
const copyResults = element("copy-results", HTMLButtonElement);
const foundGrid = element("face-found", HTMLElement);
const notFound = element("face-not-found-part", HTMLElement);
const notFoundGrid = element("face-not-found", HTMLElement);

const { event = "", token = "", worker = "" } = page.dataset;
const PHOTOS_URL = `/e/${token}/photos`;
const MINE_KEY = `face-test-${event}`;

const firstChecker = createFaceChecker(worker);
const secondChecker = createFaceChecker(worker);
const mine = new Set<string>(savedMine());
let run = newRun(0);

function newRun(loadSeconds: number): TestRun {
  return { photos: [], seconds: 0, loadSeconds, failed: 0, helpers: 0, firstMatchSeconds: null };
}

function savedMine(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(MINE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

async function photoIds(): Promise<string[]> {
  const ids: string[] = [];
  for (;;) {
    const response = await fetch(`/host/events/${event}/cover-photos?offset=${ids.length}`);
    if (!response.ok) throw new Error("Couldn’t load the list of photos.");
    const batch: { ids: string[]; more: boolean } = await response.json();
    ids.push(...batch.ids);
    if (!batch.more) return ids;
  }
}

function showNumbers(): void {
  const score = Number(matchScore.value);
  matchScoreValue.textContent = score.toFixed(2);
  const rows = resultRows(run, mine, score).flatMap(([name, value]) => [Object.assign(document.createElement("dt"), { textContent: name }), Object.assign(document.createElement("dd"), { textContent: value })]);
  numbers.replaceChildren(...rows);
}

function tile(photo: CheckedPhoto): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "face-tile";
  button.setAttribute("aria-pressed", String(mine.has(photo.id)));
  const image = new Image();
  image.loading = "lazy";
  image.alt = "Event photo";
  image.src = `${PHOTOS_URL}/${photo.id}/thumb`;
  const label = document.createElement("span");
  label.textContent = photo.faces === 0 ? "No face" : photo.score.toFixed(2);
  button.append(image, label);
  button.addEventListener("click", () => {
    if (!mine.delete(photo.id)) mine.add(photo.id);
    localStorage.setItem(MINE_KEY, JSON.stringify([...mine]));
    button.setAttribute("aria-pressed", String(mine.has(photo.id)));
    showNumbers();
  });
  return button;
}

function showResults(): void {
  const score = Number(matchScore.value);
  const isFound = (photo: CheckedPhoto) => isMatch(photo, score);
  const closestFirst = [...run.photos].sort((a, b) => b.score - a.score);
  foundGrid.replaceChildren(...closestFirst.filter(isFound).map(tile));
  notFoundGrid.replaceChildren(...closestFirst.filter((photo) => !isFound(photo)).map(tile));
  showNumbers();
}

function secondsSince(started: number): number {
  return (performance.now() - started) / 1000;
}

// The second checker starts late on purpose: by then the models are saved on the phone, so they download once.
function helper(checker: FaceChecker, getReady: () => Promise<unknown>, onPhoto: (photo: CheckedPhoto | null) => void): Helper {
  let ready: Promise<unknown> | null = null;
  return async (id) => {
    try {
      const isFirstPhoto = ready === null;
      ready ??= getReady();
      await ready;
      if (isFirstPhoto) run.helpers++;
    } catch (error) {
      console.error("face test: a checker didn't start", error);
      return "stopped";
    }
    try {
      onPhoto({ id, ...(await checker.checkPhoto(`${PHOTOS_URL}/${id}`)) });
    } catch (error) {
      console.error("face test: a photo failed", error);
      if (error instanceof CheckerStopped) return "stopped";
      onPhoto(null);
    }
    return "checked";
  };
}

async function checkEveryPhoto(ids: string[], file: File, loadSeconds: number): Promise<void> {
  run = newRun(loadSeconds);
  const started = performance.now();
  const onPhoto = (photo: CheckedPhoto | null) => {
    run.seconds = secondsSince(started);
    if (photo) run.photos.push(photo);
    else run.failed++;
    if (photo && isMatch(photo, Number(matchScore.value))) {
      run.firstMatchSeconds ??= run.seconds;
      foundGrid.append(tile(photo));
    }
    status.textContent = `Checked ${run.photos.length + run.failed} of ${ids.length}`;
    showNumbers();
  };
  const unchecked = await shareWork(ids, [helper(firstChecker, async () => {}, onPhoto), helper(secondChecker, () => secondChecker.readSelfie(file), onPhoto)]);
  run.failed += unchecked;
  run.seconds = secondsSince(started);
}

async function runTest(file: File): Promise<void> {
  status.textContent = "Getting ready. The first time downloads about 15 MB.";
  const { faces, loadSeconds } = await firstChecker.readSelfie(file);
  if (faces === 0) {
    status.textContent = "No face found. Try again with more light.";
    return;
  }
  if (faces > 1) {
    status.textContent = `Found ${faces} faces. Take one with only you in it.`;
    return;
  }
  const ids = await photoIds();
  if (ids.length === 0) {
    status.textContent = "This event has no photos yet.";
    return;
  }
  foundGrid.replaceChildren();
  notFound.hidden = true;
  copyResults.disabled = true;
  copyResults.textContent = "Copy results";
  results.hidden = false;
  // A locked phone pauses the check.
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await checkEveryPhoto(ids, file, loadSeconds);
  } finally {
    await awake?.release();
  }
  status.textContent = "Done. Tap every photo you’re in, in both lists.";
  notFound.hidden = false;
  copyResults.disabled = false;
  showResults();
}

takeSelfie.addEventListener("click", () => selfie.click());
selfie.addEventListener("change", async () => {
  const file = selfie.files?.[0];
  if (!file) return;
  takeSelfie.disabled = true;
  results.hidden = true;
  try {
    await runTest(file);
  } catch (error) {
    status.textContent = `It stopped: ${error instanceof Error ? error.message : "unknown error"}`;
  } finally {
    selfie.value = "";
    takeSelfie.disabled = false;
  }
});
matchScore.value = String(MATCH_SCORE);
matchScore.addEventListener("input", showResults);
copyResults.addEventListener("click", async () => {
  const text = resultText(run, mine, Number(matchScore.value), navigator.userAgent);
  const copied = await navigator.clipboard.writeText(text).then(() => true, () => false);
  copyResults.textContent = copied ? "Copied" : "Couldn’t copy";
});
