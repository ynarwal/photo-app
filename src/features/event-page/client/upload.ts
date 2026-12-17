// The guest page's upload queue: picks, resizing, retries and the IndexedDB store of unsent photos.
// It talks to the inline page script through the "photo-uploaded" and "unsent-removed" events on document,
// and reads the target album from document.body.dataset.uploadAlbum.
import { createPreparer } from "./dom/preparer";
import { isHeic, type Prepared } from "./_prepare";
import { createUnsentStore } from "./dom/unsent-store";
import { readTakenAtFromFile } from "./_exif";
import { LOW_BATTERY_MESSAGE, readBattery, shouldWarnLowBattery } from "./_battery";
import { createWakeLock } from "./_wake-lock";
import { showToast } from "../../../client/dom/toast";
import { createUploadStatus } from "./_upload-status";
import { uploadsAtOnce } from "./_upload-speed";
import { findKnown, permanent, sendPhoto, type Saved, type UploadError } from "./dom/send-photo";
import { buildTile } from "./dom/upload-tile";

type State = "saving" | "waiting" | "uploading" | "retrying" | "failed";
type Item = {
  file: File;
  album: string;
  id: IDBValidKey | undefined;
  tile: HTMLElement;
  img: HTMLImageElement;
  badge: HTMLElement;
  state: State;
  attempts: number;
  reason: string;
  timer: number;
  thumbUrl: string;
  sheetUrl: string;
  prepared: Prepared | null;
  prepareFailed: boolean;
  final?: boolean;
  limited?: boolean;
};

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
const MAX_AUTO_RETRIES = 6;
const LIMIT_RETRY_MS = 5 * 60 * 1000;
const MAX_PREPARED_WAITING = 2;
const SLOW_AFTER_MS = 15000;
const FLASH_MS = 120;
const BUZZ_MS = 30;

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const pick = byId<HTMLInputElement>("pick");
const token = pick.dataset.token!;
const maxBytes = Number(pick.dataset.maxBytes);
const heicUrl = pick.dataset.heicUrl!;
const prepareWorkerUrl = pick.dataset.prepareWorkerUrl!;
const grid = byId<HTMLElement>("grid");
const status = byId<HTMLElement>("status");
const uploadAnnounce = byId<HTMLElement>("upload-announce");
const flash = byId<HTMLElement>("flash");
const uploadSheet = byId<HTMLDialogElement>("upload-sheet");
const unsentReason = byId<HTMLElement>("unsent-reason");
const unsentRetry = byId<HTMLButtonElement>("unsent-retry");
const unsentRemove = byId<HTMLButtonElement>("unsent-remove");
const unsentImg = byId<HTMLImageElement>("unsent-img");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const unsent: Item[] = [];
let inFlight = 0;
let total = 0;
let finished = 0;
let failed = 0;
let blocked = 0;
let currentUnsent: Item | null = null;
let lastProgressAt = Date.now();
let measuredBytesPerSecond: number | null = null;

function retryAllFailed(): void {
  for (const item of unsent.filter((i) => i.state === "failed" && !i.final)) retryItem(item);
}

const renderStatus = createUploadStatus({
  status, bar: byId<HTMLElement>("bar"),
  announcer: uploadAnnounce,
  makeRetryButton: () => document.createElement("button"),
  retryAll: retryAllFailed,
  onAllUploaded: () => {
    if (reducedMotion.matches) return;
    navigator.vibrate?.(BUZZ_MS);
  },
});

function showStatus(): void {
  const waitingOnLimit = unsent.some((i) => i.state === "failed" && i.limited);
  const isStalled = inFlight > 0 && navigator.onLine && Date.now() - lastProgressAt >= SLOW_AFTER_MS;
  renderStatus({ total, finished, failed, blocked, waitingOnLimit, slow: isStalled });
}

const prepare = createPreparer(prepareWorkerUrl, heicUrl);

const { saveUnsent, saveCopies, forgetUnsent, readUnsent } = createUnsentStore(token);

function addUnsent(file: File, album: string, id: IDBValidKey | undefined): Item {
  const { tile, open, img, badge } = buildTile(file, album);
  const item: Item = { file, album, id, tile, img, badge, state: "saving", attempts: 0, reason: "", timer: 0, thumbUrl: "", sheetUrl: "", prepared: null, prepareFailed: false };
  open.addEventListener("click", () => openUnsent(item));
  unsent.push(item);
  setState(item, "saving");
  grid.prepend(tile);
  return item;
}

let isPreparing = false;

// One photo at a time, and never more than two prepared photos waiting for their upload.
function fillPrepared(): void {
  if (isPreparing) return;
  const isQueued = (i: Item) => i.state === "waiting" || i.state === "saving";
  const readyCount = unsent.filter((i) => i.prepared && isQueued(i)).length;
  if (readyCount >= MAX_PREPARED_WAITING) return;
  const next = unsent.find((i) => isQueued(i) && !i.prepared && !i.prepareFailed);
  if (!next) return;
  isPreparing = true;
  void makeCopies(next).then(() => {
    isPreparing = false;
    pump();
  });
}

async function makeCopies(item: Item): Promise<void> {
  try {
    item.prepared = await prepare(item.file);
  } catch {
    item.prepareFailed = true;
    item.tile.classList.add("no-preview");
    return;
  }
  if (item.id !== undefined) saveCopies(item.id, item.prepared);
  showThumb(item);
}

function showThumb(item: Item): void {
  if (item.thumbUrl || !item.prepared) return;
  item.thumbUrl = URL.createObjectURL(item.prepared.thumb);
  item.img.src = item.thumbUrl;
}

function revokeSheetUrl(item: Item): void {
  if (item.sheetUrl) URL.revokeObjectURL(item.sheetUrl);
  item.sheetUrl = "";
}

function setState(item: Item, state: State): void {
  item.state = state;
  item.tile.dataset.state = state === "failed" || state === "retrying" ? state : "uploading";
  item.badge.setAttribute("aria-label", state === "failed" ? "Didn’t upload" : "Uploading");
}

function setProgress(item: Item, pct: number): void {
  item.badge.querySelector(".ring")!.setAttribute("stroke-dasharray", pct + " " + (100 - pct));
  item.tile.style.setProperty("--p", String(pct / 100));
}

const holdScreenAwake = createWakeLock(navigator, document);

function pump(): void {
  holdScreenAwake(unsent.some((i) => i.state !== "failed"));
  fillPrepared();
  if (inFlight >= uploadsAtOnce(measuredBytesPerSecond) || !navigator.onLine) return;
  const item = unsent.find((i) => i.state === "waiting" && (i.prepared || i.prepareFailed));
  if (!item) return;
  inFlight++;
  if (inFlight === 1) lastProgressAt = Date.now();
  setState(item, "uploading");
  void upload(item).then(() => {
    inFlight--;
    pump();
  });
  pump();
}

async function upload(item: Item): Promise<void> {
  const file = item.file;
  try {
    const cantOpen = "This browser can’t open " + file.name + ". Try again from your phone’s camera roll.";
    const isOtherFile = file.type !== "" && !file.type.startsWith("image/");
    if (isOtherFile) throw permanent(file.name + " isn’t a photo, so it can’t be shared.", true);
    if (file.type === "" && !isHeic(file)) throw permanent(cantOpen, true);
    if (file.size > maxBytes) throw permanent(file.name + " is over 25 MB, which is too big to share.", true);
    const prepared = item.prepared;
    if (!prepared) throw permanent(cantOpen, true);
    const known = await findKnown(token, prepared.original);
    if (known) {
      finishUnsent(item, known);
      return;
    }
    const body = new FormData();
    body.append("original", prepared.original, prepared.originalName);
    body.append("album", item.album);
    body.append("width", String(prepared.width));
    body.append("height", String(prepared.height));
    const takenAt = await readTakenAtFromFile(file);
    if (takenAt !== null) body.append("taken_at", String(takenAt));
    body.append("thumb", prepared.thumb, "thumb.jpg");
    body.append("display", prepared.display, "display.jpg");
    const saved = await sendPhoto(token, body, {
      activity: () => {
        lastProgressAt = Date.now();
      },
      progress: (pct) => setProgress(item, pct),
      measured: (bytesPerSecond) => {
        measuredBytesPerSecond = bytesPerSecond;
      },
    });
    finishUnsent(item, saved);
  } catch (caught) {
    const err = caught as UploadError;
    item.prepared = null;
    item.limited = Boolean(err.limited);
    const canRetry = !err.permanent && !err.limited && item.attempts < MAX_AUTO_RETRIES;
    if (canRetry) scheduleRetry(item);
    else giveUp(item, err.message, err.final);
  }
}

function scheduleRetry(item: Item): void {
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** item.attempts);
  item.attempts++;
  setState(item, "retrying");
  setProgress(item, 0);
  item.timer = window.setTimeout(() => {
    setState(item, "waiting");
    pump();
  }, delay);
}

function giveUp(item: Item, reason: string, final: boolean | undefined): void {
  item.reason = reason;
  item.final = Boolean(final);
  setState(item, "failed");
  if (item.final) blocked++;
  else failed++;
  showStatus();
  if (item.limited) {
    item.timer = window.setTimeout(() => {
      if (item.state === "failed") retryItem(item);
    }, LIMIT_RETRY_MS);
  }
  fetch("/e/" + token + "/upload-failed", { method: "POST", keepalive: true }).catch(() => {});
  if (currentUnsent === item) showUnsentReason(item);
}

function dropUnsent(item: Item): void {
  clearTimeout(item.timer);
  unsent.splice(unsent.indexOf(item), 1);
  forgetUnsent(item.id);
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  revokeSheetUrl(item);
  if (currentUnsent === item) uploadSheet.close();
}

function finishUnsent(item: Item, saved: Saved): void {
  finished++;
  dropUnsent(item);
  document.dispatchEvent(new CustomEvent("photo-uploaded", { detail: { id: saved.id, tile: item.tile, album: item.album } }));
  showStatus();
}

function retryItem(item: Item): void {
  clearTimeout(item.timer);
  failed--;
  item.attempts = 0;
  setProgress(item, 0);
  item.prepareFailed = false;
  setState(item, "waiting");
  showStatus();
  pump();
}

function showUnsentReason(item: Item): void {
  const isFailed = item.state === "failed";
  unsentReason.classList.toggle("failed", isFailed);
  unsentReason.textContent = isFailed ? "Didn’t upload. " + item.reason : "Not shared yet. It uploads by itself; it will try again if the connection drops.";
  unsentRetry.hidden = !isFailed || Boolean(item.final);
  unsentRemove.hidden = !isFailed;
}

function openUnsent(item: Item): void {
  currentUnsent = item;
  unsentImg.hidden = item.tile.classList.contains("no-preview");
  revokeSheetUrl(item);
  item.sheetUrl = URL.createObjectURL(item.prepared?.original ?? item.file);
  unsentImg.src = item.sheetUrl;
  showUnsentReason(item);
  uploadSheet.showModal();
}

uploadSheet.addEventListener("close", () => {
  currentUnsent = null;
});
unsentRetry.addEventListener("click", () => {
  const item = currentUnsent;
  uploadSheet.close();
  if (item) retryItem(item);
});
unsentRemove.addEventListener("click", () => {
  const item = currentUnsent;
  if (!item) return;
  if (item.final) blocked--;
  else failed--;
  total--;
  dropUnsent(item);
  item.tile.remove();
  document.dispatchEvent(new Event("unsent-removed"));
  showStatus();
});
function retryNow(): void {
  for (const item of unsent.filter((i) => i.state === "retrying")) {
    clearTimeout(item.timer);
    setState(item, "waiting");
  }
  pump();
}
window.addEventListener("online", retryNow);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") retryNow();
});
async function warnIfBatteryLow(photoCount: number): Promise<void> {
  const battery = await readBattery(navigator);
  if (shouldWarnLowBattery(battery, photoCount)) showToast(LOW_BATTERY_MESSAGE);
}

pick.addEventListener("change", () => {
  if (finished === total) {
    total = 0;
    finished = 0;
    failed = 0;
    blocked = 0;
  }
  const files: File[] = [];
  for (const file of pick.files ?? []) {
    const isSame = (other: File) => other.name === file.name && other.size === file.size && other.lastModified === file.lastModified;
    const isAlreadyQueued = unsent.some((i) => isSame(i.file)) || files.some(isSame);
    if (!isAlreadyQueued) files.push(file);
  }
  if (files.length && !reducedMotion.matches) {
    flash.classList.add("on");
    setTimeout(() => flash.classList.remove("on"), FLASH_MS);
  }
  void warnIfBatteryLow(files.length);
  total += files.length;
  showStatus();
  const album = document.body.dataset.uploadAlbum ?? "";
  for (const file of files) {
    const item = addUnsent(file, album, undefined);
    void saveUnsent(file, album).then((id) => {
      item.id = id;
      if (id !== undefined && item.prepared) saveCopies(id, item.prepared);
      setState(item, "waiting");
      pump();
    });
  }
  pick.value = "";
});
byId("upload-close").addEventListener("click", () => uploadSheet.close());

async function restoreUnsent(): Promise<void> {
  const stored = await readUnsent();
  const mine = stored.filter((entry) => entry.token === token);
  for (const entry of mine) {
    total++;
    const item = addUnsent(entry.file, entry.album, entry.id);
    if (entry.prepared) {
      item.prepared = entry.prepared;
      showThumb(item);
    }
    setState(item, "waiting");
  }
  if (!mine.length) return;
  showStatus();
  pump();
}

void restoreUnsent();

setInterval(() => {
  if (inFlight > 0) showStatus();
}, 1000);
