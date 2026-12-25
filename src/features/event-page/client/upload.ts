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
import { createKeptFiles } from "./dom/kept-files";
import { readPhotoDetails } from "./_exif";
import { createWakeLock } from "./_wake-lock";
import { createUploadStatus } from "./_upload-status";
import { createUploadSlots } from "./_upload-slots";
import { startsAgain, waitingForSignal } from "./_signal";
import { heldBack } from "./_queue-stop";
import { connectionDropped, findKnown, permanent, sendPhoto, uploadRoute, type Saved, type UploadError } from "./dom/send-photo";
import { createItem, showProgress, showState, showThumb, type Item, type Picked } from "./dom/unsent-item";
import { createUnsentSheet } from "./dom/unsent-sheet";
import { reportFailure } from "./dom/report-failure";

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
  if (unsent.some((i) => i.needsName)) asksForName();
  for (const item of unsent.filter((i) => i.state === "failed" && !i.final && !i.needsName)) retryByHand(item);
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
  const isEventFull = unsent.some((i) => i.state === "failed" && i.full);
  const isStalled = isSending() && navigator.onLine && Date.now() - lastProgressAt >= SLOW_AFTER_MS;
  const waiting = waitingForSignal({
    isOnline: navigator.onLine,
    isConnectionLost,
    pending: total - finished - failed - blocked,
    restartable: unsent.filter(startsAgain).length,
  });
  renderStatus({ total, finished, failed, blocked, waitingOnLimit, isEventFull, slow: isStalled, waitingForSignal: waiting, videos, preparing: unsent.filter(isPreparing).length });
}

const prepare = createPreparer(prepareWorkerUrl, heicUrl);

const kept = createKeptFiles(token, unsent);

function addUnsent(picked: Picked): Item {
  const item = createItem(picked);
  item.open.addEventListener("click", () => unsentSheet.open(item));
  unsent.push(item);
  total++;
  if (item.clip) videos++;
  setState(item, "waiting");
  grid.prepend(item.tile);
  return item;
}

const getNextReady = createReadyPhotos<Item>({
  unsent,
  makeCopies: async (item) => (await kept.copiesOf(item)) ?? (await prepare(item.file)),
  findKnown: async (item, original) => (refusalMessage(item.file, maxBytes) ? null : findKnown(token, original, item.album)),
  onPrepared: (item) => {
    kept.keepCopies(item);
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
  onReady: kept.keepCopies,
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
  item.full = Boolean(err.full);
  item.refused = Boolean(err.permanent);
  if (err.noAnswer) isConnectionLost = true;
  const canRetry = !err.permanent && !err.limited && item.attempts < MAX_AUTO_RETRIES;
  if (canRetry) scheduleRetry(item);
  else giveUp(item, err.message, err.final);
  for (const other of heldBack(err, unsent)) holdBack(other, err);
}

// The server would turn this photo away too, so it waits with the refused one instead of being sent.
function holdBack(item: Item, err: UploadError): void {
  clearTimeout(item.timer);
  Object.assign(item, { limited: Boolean(err.limited), full: Boolean(err.full), refused: Boolean(err.permanent), isReported: true });
  giveUp(item, err.message, false);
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
  if (item.clip && item.final) kept.forget(item);
  if (item.final) blocked++;
  else failed++;
  showStatus();
  if (item.limited) {
    item.timer = window.setTimeout(() => {
      if (item.state === "failed") retryItem(item);
    }, LIMIT_RETRY_MS);
  }
  if (!item.isReported) void reportFailure(token, item);
}

function dropUnsent(item: Item): void {
  clearTimeout(item.timer);
  unsent.splice(unsent.indexOf(item), 1);
  kept.forget(item);
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  unsentSheet.closeFor(item);
}

function finishUnsent(item: Item, saved: Saved): void {
  finished++;
  setState(item, "sent");
  showProgress(item, 100);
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

// The browser can forget the guest's name before the phone lets go of their photos, and the server takes none without one.
function asksForName(): boolean {
  return !document.dispatchEvent(new Event("photos-need-name", { cancelable: true }));
}

function holdForName(item: Item): void {
  Object.assign(item, { needsName: true, refused: true, isReported: true });
  giveUp(item, "Enter your name first.", false);
}

document.addEventListener("guest-named", () => {
  for (const item of unsent.filter((i) => i.needsName)) {
    item.needsName = false;
    retryByHand(item);
  }
});

function retryByHand(item: Item): void {
  if (item.needsName) {
    asksForName();
    return;
  }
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
    const refusal = item.clip ? clipRefusal(file, clipRules) : null;
    if (refusal) handleFailure(item, permanent(refusal, true));
    else void kept.keep(item);
  }
  showStatus();
  pump();
}

setUpPickFiles({ pick, hasReducedMotion: () => reducedMotion.matches, waitingFiles: () => unsent.map((i) => i.file), add: addPicked });

async function restoreUnsent(): Promise<void> {
  const mine = await kept.readKept();
  if (!mine.length) return;
  const isNameLost = asksForName();
  for (const entry of mine) {
    const item = addUnsent(entry);
    if (entry.prepared) item.prepared = entry.prepared;
    if (item.clip && entry.clip) Object.assign(item.clip, entry.clip, { isCopyDone: true });
    showThumb(item);
    if (isNameLost) holdForName(item);
    else setState(item, "waiting");
  }
  showStatus();
  pump();
}

void restoreUnsent();

setInterval(() => {
  if (isSending()) showStatus();
}, 1000);
