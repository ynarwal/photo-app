// The guest page's upload queue: picks, resizing, retries and the IndexedDB store of unsent photos.
// It talks to the inline page script through the "photo-uploaded" and "unsent-removed" events on document,
// and reads the target album from the input, or else from document.body.dataset.uploadAlbum.
import { byId } from "../../../client/dom/find";
import { createPreparer } from "./dom/preparer";
import { ConverterMissing } from "./_prepare";
import { createUnsentStore } from "./dom/unsent-store";
import { warnIfBatteryLow } from "./_battery";
import { createWakeLock } from "./_wake-lock";
import { showToast } from "../../../client/dom/toast";
import { createUploadStatus } from "./_upload-status";
import { uploadsAtOnce } from "./_upload-speed";
import { startsAgain, waitingForSignal } from "./_signal";
import { createStorageKeeper } from "./_keep-storage";
import { reportFailedUpload, type Saved, type UploadError } from "./dom/send-photo";
import { sendQueued, type Queued } from "./dom/send-queued";
import { buildTile, showProgress } from "./dom/upload-tile";
import { createUnsentSheet } from "./dom/unsent-sheet";
import { afterAnswer, nextToPrepare, nextToSend, originalsLeft, preparedAhead, type Answer, type Phase } from "./_upload-queue";

type State = "saving" | "waiting" | "uploading" | "retrying" | "failed";
type Item = Queued & {
  id: IDBValidKey | undefined;
  tile: HTMLElement;
  img: HTMLImageElement;
  badge: HTMLElement;
  state: State;
  attempts: number;
  reason: string;
  timer: number;
  thumbUrl: string;
  final?: boolean;
  refused?: boolean;
  limited?: boolean;
  isReported?: boolean;
};

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
const MAX_AUTO_RETRIES = 6;
const LIMIT_RETRY_MS = 5 * 60 * 1000;
const MAX_PREPARED_WAITING = 2;
const SLOW_AFTER_MS = 15000;
const FLASH_MS = 120;
const BUZZ_MS = 30;

const pick = byId("pick", HTMLInputElement);
const token = pick.dataset.token!;
const maxBytes = Number(pick.dataset.maxBytes);
const heicUrl = pick.dataset.heicUrl!;
const prepareWorkerUrl = pick.dataset.prepareWorkerUrl!;
const grid = byId("grid");
const status = byId("status");
const uploadAnnounce = byId("upload-announce");
const flash = byId("flash");
const uploadSheet = byId("upload-sheet", HTMLDialogElement);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const unsent: Item[] = [];
let inFlight = 0;
let total = 0;
let finished = 0;
let failed = 0;
let blocked = 0;
let isConnectionLost = false;
let lastProgressAt = Date.now();
let measuredBytesPerSecond: number | null = null;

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
  const isStalled = inFlight > 0 && navigator.onLine && Date.now() - lastProgressAt >= SLOW_AFTER_MS;
  const waiting = waitingForSignal({
    isOnline: navigator.onLine,
    isConnectionLost,
    pending: total - finished - failed - blocked,
    restartable: unsent.filter((i) => i.phase === "small copies" && startsAgain(i)).length,
  });
  renderStatus({ total, finished, failed, blocked, waitingOnLimit, slow: isStalled, waitingForSignal: waiting, originalsLeft: originalsLeft(unsent) });
}

const prepare = createPreparer(prepareWorkerUrl, heicUrl);

const { saveUnsent, saveCopies, markSmallCopiesSent, readCopies, forgetUnsent, readUnsent } = createUnsentStore(token);

// A photo with a server id is already in the grid and sends only its original, so it gets no tile of its own.
function addUnsent(file: File, album: string, sharesLocation: boolean, id: IDBValidKey | undefined, photoId: string | null): Item {
  const { tile, open, img, badge } = buildTile(file, album);
  const phase: Phase = photoId === null ? "small copies" : "original";
  const item: Item = { file, phase, photoId, album, sharesLocation, id, tile, img, badge, state: "saving", attempts: 0, reason: "", timer: 0, thumbUrl: "", prepared: null, prepareFailure: null };
  open.addEventListener("click", () => unsentSheet.open(item));
  unsent.push(item);
  setState(item, "saving");
  if (phase === "small copies") grid.prepend(tile);
  return item;
}

let isPreparing = false;

// One photo at a time, and never more than two prepared photos waiting for their upload.
function fillPrepared(): void {
  if (isPreparing) return;
  if (preparedAhead(unsent, (i) => i.prepared !== null) >= MAX_PREPARED_WAITING) return;
  const next = nextToPrepare(unsent, (i) => i.prepared !== null || i.prepareFailure !== null);
  if (!next) return;
  isPreparing = true;
  void makeCopies(next).then(() => {
    isPreparing = false;
    pump();
  });
}

async function makeCopies(item: Item): Promise<void> {
  try {
    item.prepared = (await readCopies(item.id)) ?? (await prepare(item.file));
  } catch (err) {
    item.prepareFailure = err instanceof ConverterMissing ? "no converter" : "unreadable";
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

function setState(item: Item, state: State): void {
  item.state = state;
  item.tile.dataset.state = state === "failed" || state === "retrying" ? state : "uploading";
  item.badge.setAttribute("aria-label", state === "failed" ? "Didn’t upload" : "Uploading");
  unsentSheet.refresh(item);
}

const holdScreenAwake = createWakeLock(navigator, document);

function pump(): void {
  holdScreenAwake(unsent.some((i) => i.state !== "failed"));
  fillPrepared();
  if (inFlight >= uploadsAtOnce(measuredBytesPerSecond) || !navigator.onLine) return;
  const item = nextToSend(unsent, (i) => i.prepared !== null || i.prepareFailure !== null);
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

const watch = (item: Item) => ({
  activity: () => {
    lastProgressAt = Date.now();
    isConnectionLost = false;
  },
  progress: (pct: number) => showProgress(item, pct),
  measured: (bytesPerSecond: number) => {
    measuredBytesPerSecond = bytesPerSecond;
  },
});

async function upload(item: Item): Promise<void> {
  try {
    const sent = await sendQueued(token, item, { maxBytes, splits: pick.dataset.split === "1" }, watch(item));
    if (sent.kind === "saved") finishUnsent(item, sent.saved);
    else settle(item, sent);
  } catch (caught) {
    const err = caught as UploadError;
    item.prepared = null;
    item.prepareFailure = null;
    item.limited = Boolean(err.limited);
    item.refused = Boolean(err.permanent);
    if (err.noAnswer) isConnectionLost = true;
    const isOriginal = item.phase === "original";
    const canRetry = !err.permanent && !err.limited && item.attempts < MAX_AUTO_RETRIES;
    if (canRetry) scheduleRetry(item);
    // The photo is already shared, so a refused original is let go, and one that keeps failing waits quietly
    // for the signal, the page being looked at again, or the page being opened again.
    else if (isOriginal && err.permanent) settle(item, { kind: "gone" });
    else if (isOriginal) park(item);
    else giveUp(item, err.message, err.final);
  }
}

function park(item: Item): void {
  setState(item, "failed");
  showStatus();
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
  if (item.final) blocked++;
  else failed++;
  showStatus();
  if (item.limited) {
    item.timer = window.setTimeout(() => {
      if (item.state === "failed") retryItem(item);
    }, LIMIT_RETRY_MS);
  }
  // A photo that starts again by itself counts once in the host's failed uploads, however often it fails.
  if (!item.isReported) void reportFailedUpload(token).then((isReported) => { item.isReported = isReported; });
}

function dropUnsent(item: Item): void {
  clearTimeout(item.timer);
  unsent.splice(unsent.indexOf(item), 1);
  forgetUnsent(item.id);
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  unsentSheet.closeFor(item);
}

// The photo is in the event now. Its record stays only while its original still has to go.
function finishUnsent(item: Item, saved: Saved): void {
  finished++;
  document.dispatchEvent(new CustomEvent("photo-uploaded", { detail: { id: saved.id, tile: item.tile, album: saved.album === item.album ? item.album : "", stillSending: total - finished - failed - blocked } }));
  item.photoId = saved.id;
  settle(item, { kind: "saved", awaitingOriginal: saved.awaitingOriginal === true });
}

function settle(item: Item, answer: Answer): void {
  if (afterAnswer(answer) === "forget") dropUnsent(item);
  else waitForOriginal(item);
  showStatus();
}

function waitForOriginal(item: Item): void {
  if (item.id !== undefined && item.photoId !== null) markSmallCopiesSent(item.id, item.photoId);
  item.phase = "original";
  item.attempts = 0;
  item.limited = false;
  item.refused = false;
  unsentSheet.closeFor(item);
  setState(item, "waiting");
}

function retryItem(item: Item): void {
  clearTimeout(item.timer);
  if (item.phase === "small copies") failed--;
  item.attempts = 0;
  showProgress(item, 0);
  setState(item, "waiting");
  showStatus();
  pump();
}

function retryByHand(item: Item): void {
  item.isReported = false;
  retryItem(item);
}

const unsentSheet = createUnsentSheet<Item>({
  sheet: uploadSheet,
  img: byId("unsent-img", HTMLImageElement),
  reason: byId("unsent-reason"),
  retry: byId("unsent-retry", HTMLButtonElement),
  remove: byId("unsent-remove", HTMLButtonElement),
  onRetry: retryByHand,
  onRemove: (item) => {
    if (item.final) blocked--;
    else failed--;
    total--;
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
const keepStorage = createStorageKeeper(navigator.storage);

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
  void warnIfBatteryLow(navigator, files.length + originalsLeft(unsent), showToast);
  if (files.length) keepStorage();
  total += files.length;
  showStatus();
  const album = pick.dataset.album ?? document.body.dataset.uploadAlbum ?? "";
  for (const file of files) {
    const item = addUnsent(file, album, pick.dataset.savesLocation === "1", undefined, null);
    void saveUnsent(file, album, item.sharesLocation).then((id) => {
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
    const photoId = entry.photoId ?? null;
    if (photoId === null) total++;
    const item = addUnsent(entry.file, entry.album, entry.sharesLocation, entry.id, photoId);
    item.prepared = entry.prepared;
    showThumb(item);
    setState(item, "waiting");
  }
  if (!mine.length) return;
  void warnIfBatteryLow(navigator, mine.length, showToast);
  showStatus();
  pump();
}

void restoreUnsent();

setInterval(() => {
  if (inFlight > 0) showStatus();
}, 1000);
