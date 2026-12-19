// The host's face test page: a selfie, a check of every photo in the event, and how well it did.

import { MATCH_SCORE } from "./_matcher";
import { resultRows, resultText, type CheckedPhoto, type TestRun } from "./_tally";
import { createFaceChecker } from "./dom/face-checker";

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
const notFoundGrid = element("face-not-found", HTMLElement);

const { event = "", token = "", worker = "" } = page.dataset;
const PHOTOS_URL = `/e/${token}/photos`;
const MINE_KEY = `face-test-${event}`;

const checker = createFaceChecker(worker);
const mine = new Set<string>(savedMine());
let run: TestRun = { photos: [], seconds: 0, loadSeconds: 0, failed: 0 };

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
  const closestFirst = [...run.photos].sort((a, b) => b.score - a.score);
  foundGrid.replaceChildren(...closestFirst.filter((photo) => photo.score >= score).map(tile));
  notFoundGrid.replaceChildren(...closestFirst.filter((photo) => photo.score < score).map(tile));
  results.hidden = false;
  showNumbers();
}

async function checkEveryPhoto(ids: string[], loadSeconds: number): Promise<void> {
  run = { photos: [], seconds: 0, loadSeconds, failed: 0 };
  const started = performance.now();
  for (const id of ids) {
    try {
      run.photos.push({ id, ...(await checker.checkPhoto(`${PHOTOS_URL}/${id}`)) });
    } catch (error) {
      console.error("face test: a photo failed", error);
      run.failed++;
    }
    status.textContent = `Checked ${run.photos.length + run.failed} of ${ids.length}`;
  }
  run.seconds = (performance.now() - started) / 1000;
}

async function runTest(file: File): Promise<void> {
  status.textContent = "Getting ready. The first time downloads about 15 MB.";
  const { faces, loadSeconds } = await checker.readSelfie(file);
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
  // A locked phone pauses the check.
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await checkEveryPhoto(ids, loadSeconds);
  } finally {
    await awake?.release();
  }
  status.textContent = "Done. Tap every photo you’re in, in both lists.";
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
