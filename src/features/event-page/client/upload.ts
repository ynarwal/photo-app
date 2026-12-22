// The guest page's upload queue: picks, resizing, retries and the IndexedDB stores of unsent photos and videos.
// It talks to the inline page script through the "photo-uploaded" and "unsent-removed" events on document,
// and reads the target album from the input, or else from document.body.dataset.uploadAlbum.
import { byId } from "../../../client/dom/find";
import { createPreparer } from "./dom/preparer";
import { cantOpenMessage, refusalMessage } from "./_refusal";
import { createReadyPhotos, isReady, NOT_READY } from "./_ready-photos";
import { clipRefusal } from "./_clip-file";
import { isPreparing } from "./_clip-lane";
import { setUpPickFiles } from "./dom/pick-files";
import type { UploadState } from "./_tile-state";
import { createClipJobs } from "./dom/clip-jobs";
import { createClipLane } from "./dom/clip-lane";
import { createUnsentStore } from "./dom/unsent-store";
import { readPhotoDetails } from "./_exif";
import { createWakeLock } from "./_wake-lock";
import { createUploadStatus } from "./_upload-status";
import { createUploadSlots } from "./_upload-slots";
import { startsAgain, waitingForSignal } from "./_signal";
import { connectionDropped, findKnown, permanent, sendPhoto, uploadRoute, type Saved, type UploadError } from "./dom/send-photo";
import { createItem, showProgress, showState, showThumb, type Item, type Picked } from "./dom/unsent-item";
import { createUnsentSheet } from "./dom/unsent-sheet";

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
const MAX_AUTO_RETRIES = 6;
const LIMIT_RETRY_MS = 5 * 60 * 1000;
const SLOW_AFTER_MS = 15000;
const BUZZ_MS = 30;

const pick = byId("pick", HTMLInputElement);
const token = pick.dataset.token!;
const maxBytes = Number(pick.dataset.maxBytes);
const heicUrl = pick.dataset.heicUrl!;
const prepareWorkerUrl = pick.dataset.prepareWorkerUrl!;
const clipRules = { isAllowed: pick.dataset.clips === "1", maxBytes: Number(pick.dataset.clipMaxBytes) };
const grid = byId("grid");
const status = byId("status");
const uploadAnnounce = byId("upload-announce");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const unsent: Item[] = [];
let total = 0;
let videos = 0;
let finished = 0;
let failed = 0;
let blocked = 0;
let isConnectionLost = false;
let lastProgressAt = Date.now();
const slots = createUploadSlots();

function retryAllFailed(): void {
  for (const item of unsent.filter((i) => i.state === "failed" && !i.final)) retryByHand(item);
}

const renderStatus = createUploadStatus({
  status, bar: byId("bar"),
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
  const isStalled = isSending() && navigator.onLine && Date.now() - lastProgressAt >= SLOW_AFTER_MS;
  const waiting = waitingForSignal({
    isOnline: navigator.onLine,
    isConnectionLost,
    pending: total - finished - failed - blocked,
    restartable: unsent.filter(startsAgain).length,
  });
  renderStatus({ total, finished, failed, blocked, waitingOnLimit, slow: isStalled, waitingForSignal: waiting, videos, preparing: unsent.filter(isPreparing).length });
}

const prepare = createPreparer(prepareWorkerUrl, heicUrl);

const photoStore = createUnsentStore(token, "photo-app-unsent");
const clipStore = createUnsentStore(token, "photo-app-unsent-clips");
const storeOf = (item: Item) => (item.clip ? clipStore : photoStore);

function addUnsent(picked: Picked): Item {
  const item = createItem(picked);
  item.open.addEventListener("click", () => unsentSheet.open(item));
  unsent.push(item);
  total++;
  if (item.clip) videos++;
  setState(item, "saving");
  grid.prepend(item.tile);
  return item;
}

const getNextReady = createReadyPhotos<Item>({
  unsent,
  makeCopies: async (item) => (await photoStore.readCopies(item.id)) ?? (await prepare(item.file)),
  findKnown: async (item, original) => (refusalMessage(item.file, maxBytes) ? null : findKnown(token, original, item.album)),
  onPrepared: (item, prepared) => {
    if (item.id !== undefined) photoStore.saveCopies(item.id, { prepared });
    showThumb(item);
  },
  onUnreadable: (item) => item.tile.classList.add("no-preview"),
  isOnline: () => navigator.onLine,
  onChange: () => pump(),
});

function setState(item: Item, state: UploadState): void {
  showState(item, state);
  unsentSheet.refresh(item);
}

function connectionMoved(): void {
  lastProgressAt = Date.now();
  isConnectionLost = false;
}

const clipLane = createClipLane<Item>({
  token,
  unsent,
  jobs: createClipJobs(pick.dataset.clipWorkerUrl ?? ""),
  meter: slots.meter,
  photosSending: slots.inFlight,
  show: (item, state) => {
    setState(item, state);
    showStatus();
  },
  progress: showProgress,
  onChecked: showThumb,
  onReady: keepCopies,
  onSent: finishUnsent,
  onFailed: handleFailure,
  onMove: connectionMoved,
  onChange: () => pump(),
});

function isSending(): boolean {
  return slots.inFlight() > 0 || clipLane.isSending();
}

const holdScreenAwake = createWakeLock(navigator, document);

function pump(): void {
  holdScreenAwake(unsent.some((i) => i.state !== "failed"));
  getNextReady();
  if (!isSending()) lastProgressAt = Date.now();
  clipLane.pump();
  if (!slots.canStart(uploadRoute()) || !navigator.onLine) return;
  const item = unsent.find((i) => !i.clip && i.state === "waiting" && isReady(i));
  if (!item) return;
  const slot = slots.take();
  setState(item, "uploading");
  const filesSent = () => {
    slot.filesSent();
    pump();
  };
  void upload(item, filesSent).then(() => {
    slot.done();
    pump();
  });
  pump();
}

async function upload(item: Item, filesSent: () => void): Promise<void> {
  const file = item.file;
  try {
    const refusal = refusalMessage(file, maxBytes);
    if (refusal) throw permanent(refusal, true);
    const prepared = item.prepared;
    if (!prepared) throw item.prepareFailure === "no converter" ? connectionDropped() : permanent(cantOpenMessage(file), true);
    if (item.known) {
      finishUnsent(item, item.known);
      return;
    }
    const saved = await sendPhoto(token, { prepared, album: item.album, details: await readPhotoDetails(file, item.sharesLocation) }, {
      activity: connectionMoved,
      progress: (pct) => showProgress(item, pct),
      filesSent,
      meter: slots.meter,
      measured: slots.measured,
    });
    finishUnsent(item, saved);
  } catch (caught) {
    handleFailure(item, caught as UploadError);
  }
}

function handleFailure(item: Item, err: UploadError): void {
  Object.assign(item, NOT_READY);
  item.limited = Boolean(err.limited);
  item.refused = Boolean(err.permanent);
  if (err.noAnswer) isConnectionLost = true;
  const canRetry = !err.permanent && !err.limited && item.attempts < MAX_AUTO_RETRIES;
  if (canRetry) scheduleRetry(item);
  else giveUp(item, err.message, err.final);
}

function scheduleRetry(item: Item): void {
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** item.attempts);
  item.attempts++;
  setState(item, "retrying");
  showProgress(item, 0);
  showStatus();
  item.timer = window.setTimeout(() => {
    setState(item, "waiting");
    pump();
  }, delay);
}

function giveUp(item: Item, reason: string, final: boolean | undefined): void {
  item.reason = reason;
  item.final = Boolean(final);
  setState(item, "failed");
  if (item.clip && item.final) clipStore.forgetUnsent(item.id);
  if (item.final) blocked++;
  else failed++;
  showStatus();
  if (item.limited) {
    item.timer = window.setTimeout(() => {
      if (item.state === "failed") retryItem(item);
    }, LIMIT_RETRY_MS);
  }
  if (!item.isReported) void reportFailure(item);
}

// A photo that starts again by itself counts once in the host's failed uploads, however often it fails.
async function reportFailure(item: Item): Promise<void> {
  const res = await fetch("/e/" + token + "/upload-failed", { method: "POST", keepalive: true }).catch(() => null);
  item.isReported = res !== null && res.ok;
}

function dropUnsent(item: Item): void {
  clearTimeout(item.timer);
  unsent.splice(unsent.indexOf(item), 1);
  storeOf(item).forgetUnsent(item.id);
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  unsentSheet.closeFor(item);
}

function finishUnsent(item: Item, saved: Saved): void {
  finished++;
  dropUnsent(item);
  document.dispatchEvent(new CustomEvent("photo-uploaded", { detail: { id: saved.id, tile: item.tile, album: saved.album === item.album ? item.album : "", stillSending: total - finished - failed - blocked } }));
  showStatus();
}

function retryItem(item: Item): void {
  clearTimeout(item.timer);
  failed--;
  item.attempts = 0;
  showProgress(item, 0);
  setState(item, "waiting");
  showStatus();
  pump();
}

function retryByHand(item: Item): void {
  item.isReported = false;
  if (item.clip) Object.assign(item.clip, { upload: null, timesLost: 0 });
  retryItem(item);
}

const unsentSheet = createUnsentSheet<Item>({
  onRetry: retryByHand,
  onRemove: (item) => {
    if (item.final) blocked--;
    else failed--;
    total--;
    if (item.clip) videos--;
    dropUnsent(item);
    item.tile.remove();
    document.dispatchEvent(new Event("unsent-removed"));
    showStatus();
  },
});

function retryNow(): void {
  for (const item of unsent.filter((i) => i.prepareFailure === "no converter")) item.prepareFailure = null;
  for (const item of unsent.filter((i) => i.state === "retrying")) {
    clearTimeout(item.timer);
    setState(item, "waiting");
  }
  for (const item of unsent.filter(startsAgain)) retryItem(item);
  pump();
}
window.addEventListener("online", () => {
  isConnectionLost = false;
  retryNow();
  if (unsent.length) showStatus();
});
window.addEventListener("offline", () => {
  if (unsent.length) showStatus();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") retryNow();
});

function addPicked(files: File[], album: string): void {
  if (finished === total) {
    total = 0;
    videos = 0;
    finished = 0;
    failed = 0;
    blocked = 0;
  }
  for (const file of files) {
    const item = addUnsent({ file, album, sharesLocation: pick.dataset.savesLocation === "1", id: undefined });
    if (item.clip) startClip(item);
    else void photoStore.saveUnsent(file, album, item.sharesLocation).then((id) => {
      item.id = id;
      if (id !== undefined && item.prepared) photoStore.saveCopies(id, { prepared: item.prepared });
      setState(item, "waiting");
      pump();
    });
  }
  showStatus();
  pump();
}

// A video doesn't wait to be stored: that can take a while, and a phone short of space may refuse.
function startClip(item: Item): void {
  const refusal = clipRefusal(item.file, clipRules);
  if (refusal) {
    handleFailure(item, permanent(refusal, true));
    return;
  }
  setState(item, "waiting");
  void clipStore.saveUnsent(item.file, item.album, item.sharesLocation).then((id) => {
    item.id = id;
    const isStillNeeded = unsent.includes(item) && !item.final;
    if (isStillNeeded) keepCopies(item);
    else clipStore.forgetUnsent(id);
  });
}

function keepCopies({ id, clip }: Item): void {
  if (id !== undefined && clip?.checked && clip.isCopyDone) clipStore.saveCopies(id, { clip: { checked: clip.checked, copy: clip.copy } });
}

setUpPickFiles({ pick, hasReducedMotion: () => reducedMotion.matches, waitingFiles: () => unsent.map((i) => i.file), add: addPicked });

async function restoreUnsent(): Promise<void> {
  const stored = await Promise.all([photoStore.readUnsent(), clipStore.readUnsent()]);
  const mine = stored.flat().filter((entry) => entry.token === token);
  for (const entry of mine) {
    const item = addUnsent(entry);
    if (entry.prepared) item.prepared = entry.prepared;
    if (item.clip && entry.clip) Object.assign(item.clip, entry.clip, { isCopyDone: true });
    showThumb(item);
    setState(item, "waiting");
  }
  if (!mine.length) return;
  showStatus();
  pump();
}

void restoreUnsent();

setInterval(() => {
  if (isSending()) showStatus();
}, 1000);
