// The guest page's upload queue: picks, resizing, retries and the IndexedDB store of unsent photos.
// It talks to the inline page script through the "photo-uploaded" and "unsent-removed" events on document,
// and reads the target album from document.body.dataset.uploadAlbum.

import { canPrepareInWorker, createWorkerPreparer } from "./_prepare-in-worker";
import { isHeic, prepare as prepareFile, type Prepared, type Tools } from "./_prepare";
import { readTakenAtFromFile } from "./_exif";
import { LOW_BATTERY_MESSAGE, readBattery, shouldWarnLowBattery } from "./_battery";
import { createWakeLock } from "./_wake-lock";
import { showToast } from "./_toast";
import { createUploadStatus } from "./_upload-status";
import { uploadsAtOnce } from "./_upload-speed";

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
type StoredEntry = { id: IDBValidKey; token: string; file: File; album: string; prepared?: Prepared };
type Saved = { id: string; pending: boolean; saveName: string };
type UploadError = Error & { permanent?: boolean; final?: boolean; limited?: boolean };

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
const MAX_AUTO_RETRIES = 6;
const LIMIT_RETRY_MS = 5 * 60 * 1000;
const MAX_PREPARED_WAITING = 2;
const SLOW_AFTER_MS = 15000;
const STALL_ABORT_MS = 30000;
const FLASH_MS = 120;
const BUZZ_MS = 30;
const UNSENT_STORE = "unsent";
const CLOUD_SVG =
  '<svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ring" cx="14" cy="14" r="12.5" pathLength="100" stroke-dasharray="0 100"/><g transform="translate(4 4.5) scale(.8)"><path d="M6.5 19a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 17.7 9.5 4.8 4.8 0 0 1 17.5 19z"/><path class="slash" d="M3 3l18 18"/></g></svg>';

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
  status,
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

function readImageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

const browserTools: Tools = {
  createBitmap: (source, resize) =>
    createImageBitmap(source as ImageBitmapSource, {
      ...resize,
      imageOrientation: "from-image",
      ...(resize ? { resizeQuality: "high" } : {}),
    }),
  readSize: readImageSize,
  createCanvas: () => document.createElement("canvas"),
  decodeHeic: async (file) => {
    const heic = (await import(/* @vite-ignore */ heicUrl)) as typeof import("./heic");
    return heic.decodeHeic(file);
  },
};

const prepareInWorker = canPrepareInWorker() ? createWorkerPreparer(prepareWorkerUrl, heicUrl) : null;

async function prepare(file: File): Promise<Prepared> {
  if (prepareInWorker) {
    const size = isHeic(file) ? null : await readImageSize(file);
    try {
      return await prepareInWorker(file, size);
    } catch {
      // Fall through to the main thread.
    }
  }
  return prepareFile(browserTools, file);
}

function openUnsentDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (!window.indexedDB) {
      resolve(null);
      return;
    }
    const req = indexedDB.open("photo-app-unsent", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(UNSENT_STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

const unsentDb = openUnsentDb();

async function unsentRequest<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await unsentDb;
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(UNSENT_STORE, mode);
      const req = act(tx.objectStore(UNSENT_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function saveUnsent(file: File, album: string): Promise<IDBValidKey | undefined> {
  return unsentRequest("readwrite", (s) => s.add({ token, file, album }));
}

// Keeps the copies with the photo's record so a reload doesn't make them again. A removed record stays removed.
function saveCopies(id: IDBValidKey, prepared: Prepared): void {
  void unsentRequest("readwrite", (s) => {
    const read = s.get(id);
    read.onsuccess = () => {
      if (read.result) s.put({ ...read.result, prepared });
    };
    return read;
  });
}

function forgetUnsent(id: IDBValidKey | undefined): void {
  if (id === undefined) return;
  void unsentRequest("readwrite", (s) => s.delete(id));
}

function addUnsent(file: File, album: string, id: IDBValidKey | undefined): Item {
  const tile = document.createElement("div");
  tile.className = "uploading";
  tile.dataset.album = album;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "local";
  open.setAttribute("aria-label", "View photo " + file.name);
  const img = document.createElement("img");
  img.alt = "";
  const badge = document.createElement("span");
  badge.className = "cloud";
  badge.setAttribute("role", "img");
  badge.innerHTML = CLOUD_SVG;
  const filename = document.createElement("span");
  filename.className = "filename";
  filename.textContent = file.name;
  img.addEventListener("error", () => tile.classList.add("no-preview"));
  img.addEventListener("load", () => tile.classList.remove("no-preview"));
  open.append(img, filename);
  tile.append(open, badge);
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

function permanent(message: string, final = false): UploadError {
  const err: UploadError = new Error(message);
  err.permanent = true;
  err.final = final;
  return err;
}

function sendPhoto(item: Item, body: FormData): Promise<Saved> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/e/" + token + "/photos");
    const startedAt = Date.now();
    let lastMoveAt = startedAt;
    const stallMs = (window as { uploadStallMs?: number }).uploadStallMs ?? STALL_ABORT_MS;
    const watchdog = setInterval(
      () => {
        if (Date.now() - lastMoveAt < stallMs) return;
        clearInterval(watchdog);
        xhr.abort();
        reject(new Error("The connection dropped."));
      },
      Math.min(1000, stallMs),
    );
    xhr.onloadend = () => clearInterval(watchdog);
    xhr.upload.onprogress = (p) => {
      lastMoveAt = Date.now();
      lastProgressAt = Date.now();
      if (p.lengthComputable) setProgress(item, Math.round((p.loaded / p.total) * 100));
    };
    xhr.onload = () => {
      lastProgressAt = Date.now();
      if (xhr.status === 201) {
        const sentBytes = [...body.values()].reduce((sum, part) => sum + (part instanceof Blob ? part.size : 0), 0);
        measuredBytesPerSecond = sentBytes / Math.max(0.001, (Date.now() - startedAt) / 1000);
        resolve(JSON.parse(xhr.responseText) as Saved);
        return;
      }
      if (xhr.status === 429) {
        const err: UploadError = new Error((xhr.responseText || "Too many photos.") + " Try again in a while.");
        err.limited = true;
        reject(err);
        return;
      }
      const isTemporary = xhr.status >= 500 || xhr.status === 408;
      reject(isTemporary ? new Error("The server was busy.") : permanent(xhr.responseText || "The server turned it down."));
    };
    xhr.onerror = () => reject(new Error("The connection dropped."));
    xhr.send(body);
  });
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Asks the server whether the event already has this file; any failure just means "send it".
async function findKnown(original: Blob): Promise<Saved | null> {
  try {
    const hash = await sha256Hex(original);
    const res = await fetch("/e/" + token + "/photos/known", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hash }),
    });
    if (!res.ok) return null;
    const found = (await res.json()) as { known: boolean; id: string; pending: boolean; saveName: string };
    return found.known ? { id: found.id, pending: found.pending, saveName: found.saveName } : null;
  } catch {
    return null;
  }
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
    const known = await findKnown(prepared.original);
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
    finishUnsent(item, await sendPhoto(item, body));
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
  document.dispatchEvent(new CustomEvent("photo-uploaded", { detail: { id: saved.id, pending: saved.pending, saveName: saved.saveName, tile: item.tile, album: item.album } }));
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
  const stored = (await unsentRequest<StoredEntry[]>("readonly", (s) => s.getAll())) ?? [];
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
