// The Guestbook tab on the event page. It talks to the inline page script through the "guestbook-need-name" event on document.

import { byId, find } from "../../../client/dom/find";
import { whileBusy } from "../../../client/dom/busy";
import { hideToast, showError } from "../../../client/dom/toast";
import { roomLeftNews } from "./_room-left";
import { setUpRecorder, type Mode } from "./dom/guestbook-recorder";
import { setUpRows, type Message } from "./dom/guestbook-row";

const RECORDING_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

const section = byId("guestbook");
const base = `/e/${section.dataset.token}/guestbook`;
const isHost = section.dataset.host === "1";
const voiceMax = Number(section.dataset.voiceMax);
const tab = byId("guestbook-tab", HTMLButtonElement);
const tabCount = byId("guestbook-tab-count");
const tabsNav = byId("tabs");
const list = byId("gb-list", HTMLOListElement);
const empty = byId("gb-empty");
const statusLine = byId("gb-status");
const writeButton = byId("gb-write", HTMLButtonElement);
const sheet = byId("gb-sheet", HTMLDialogElement);
const sheetTitle = byId("gb-sheet-title");
const noteForm = byId("gb-note-form", HTMLFormElement);
const note = byId("gb-note", HTMLTextAreaElement);
const count = byId("gb-count");
const roomLeft = byId("gb-room-left");
const noteError = byId("gb-error");
const sendNote = byId("gb-send-note", HTMLButtonElement);
const voiceEntry = byId("gb-voice-entry");
const recorderPanel = byId("gb-recorder");
const reviewPanel = byId("gb-review");
const voiceError = byId("gb-voice-error");
const sendVoice = byId("gb-send-voice", HTMLButtonElement);
const rerecord = byId("gb-rerecord", HTMLButtonElement);
const back = byId("gb-back", HTMLButtonElement);
const deleteSheet = document.getElementById("gb-delete-sheet") as HTMLDialogElement | null;

const canRecord = typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
const recordingType = canRecord
  ? RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null
  : null;

const row = setUpRows({ base, isHost, list });

function syncEmpty() {
  empty.hidden = list.children.length > 0;
  tabCount.textContent = String(list.children.length);
  tabCount.hidden = list.children.length === 0;
}

async function loadList(isQuiet = false) {
  const res = await fetch(base).catch(() => null);
  if (!res || !res.ok) {
    if (!isQuiet) statusLine.textContent = "Couldn’t load the guestbook. Check your connection and try again.";
    return;
  }
  const data = (await res.json()) as { messages: Message[] };
  statusLine.textContent = "";
  const isPlaying = [...list.querySelectorAll("audio")].some((a) => !a.paused);
  if (isQuiet && isPlaying) {
    // Rebuilding rows would cut off the voice message being played.
    tabCount.textContent = String(data.messages.length);
    tabCount.hidden = data.messages.length === 0;
    return;
  }
  list.replaceChildren(...data.messages.map(row));
  syncEmpty();
}

function isOpen(): boolean {
  return document.body.classList.contains("guestbook-open");
}

function openGuestbook() {
  document.body.classList.add("guestbook-open");
  for (const t of tabsNav.querySelectorAll(".tab")) t.setAttribute("aria-pressed", String(t === tab));
  tabsNav.hidden = false;
  history.replaceState(null, "", `${location.pathname}${location.search}#guestbook`);
  loadList();
}

function closeGuestbook() {
  document.body.classList.remove("guestbook-open");
  tab.setAttribute("aria-pressed", "false");
  if (location.hash === "#guestbook") history.replaceState(null, "", location.pathname + location.search);
}

tab.addEventListener("click", openGuestbook);
tabsNav.addEventListener("click", (e) => {
  if ((e.target as Element).closest(".tab:not(#guestbook-tab)")) closeGuestbook();
});
byId("pick", HTMLInputElement).addEventListener("change", () => {
  if (isOpen()) tabsNav.querySelector<HTMLButtonElement>('.tab[data-album=""]')?.click();
});

function setMode(mode: Mode) {
  noteForm.hidden = mode !== "write";
  voiceEntry.hidden = mode !== "write" || recordingType === null;
  recorderPanel.hidden = mode !== "recording";
  reviewPanel.hidden = mode !== "review";
  sheetTitle.textContent = mode === "write" ? "Leave a note" : "Voice message";
}

function showNoteError(message: string) {
  noteError.textContent = message;
  noteError.hidden = message === "";
  note.setAttribute("aria-invalid", String(message !== ""));
}

function showVoiceError(message: string) {
  voiceError.textContent = message;
  voiceError.hidden = message === "";
}

function syncCount() {
  count.textContent = `${note.value.length} / ${note.maxLength}`;
  const news = roomLeftNews(note.value.length, note.maxLength);
  if (roomLeft.textContent !== news) roomLeft.textContent = news;
}

const recorder = setUpRecorder({ voiceMax, recordingType, setMode, showNoteError, showVoiceError });

function addMessage(message: Message, confirmation: string) {
  list.prepend(row(message));
  syncEmpty();
  statusLine.textContent = confirmation;
  sheet.close();
}

async function errorText(res: Response | null, fallback: string): Promise<string> {
  if (!res) return `${fallback} Check your connection and try again.`;
  const text = await res.text();
  return res.status < 500 && text.length < 200 && text ? text : fallback;
}

const CANT_SEND_CLOSED = "Couldn’t send your message. Tap “Leave a note” to try again.";
let isSendingVoice = false;

function openSheet() {
  hideToast(CANT_SEND_CLOSED);
  syncCount();
  const hasRecording = recorder.recording() !== null;
  setMode(hasRecording ? "review" : "write");
  sheet.showModal();
  if (hasRecording) sendVoice.focus();
  else note.focus();
}

// The sheet closes once the message is sent, which would lose a recording started meanwhile.
function setSendingVoice(isSending: boolean) {
  isSendingVoice = isSending;
  for (const button of [sendVoice, rerecord, back]) button.disabled = isSending;
}

function sayIfClosed() {
  if (!sheet.open) showError(CANT_SEND_CLOSED);
}

writeButton.addEventListener("click", () => {
  document.dispatchEvent(new CustomEvent("guestbook-need-name", { detail: openSheet }));
});
byId("gb-cancel", HTMLButtonElement).addEventListener("click", () => sheet.close());
sheet.addEventListener("close", () => {
  if (!isSendingVoice) recorder.cancel();
  showNoteError("");
  showVoiceError("");
  writeButton.focus();
});
note.addEventListener("input", () => {
  syncCount();
  if (!noteError.hidden) showNoteError("");
});
noteForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = note.value.trim();
  if (!body) {
    showNoteError("Write a note first.");
    note.focus();
    return;
  }
  sendNote.disabled = true;
  const res = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) }).catch(() => null);
  sendNote.disabled = false;
  if (!res || !res.ok) {
    showNoteError(await errorText(res, "Couldn’t send your note."));
    sayIfClosed();
    return;
  }
  hideToast(CANT_SEND_CLOSED);
  note.value = "";
  addMessage((await res.json()) as Message, "Your note is in the guestbook.");
});

byId("gb-record", HTMLButtonElement).addEventListener("click", recorder.start);
byId("gb-stop", HTMLButtonElement).addEventListener("click", recorder.stop);
rerecord.addEventListener("click", recorder.start);
back.addEventListener("click", () => {
  recorder.clearPreview();
  setMode("write");
  note.focus();
});
sendVoice.addEventListener("click", async () => {
  const recording = recorder.recording();
  if (!recording) return;
  showVoiceError("");
  setSendingVoice(true);
  const res = await fetch(`${base}/voice?duration=${recording.seconds}`, {
    method: "POST",
    headers: { "content-type": recording.blob.type || recordingType! },
    body: recording.blob,
  }).catch(() => null);
  setSendingVoice(false);
  if (!res || !res.ok) {
    showVoiceError(await errorText(res, "Couldn’t send your voice message."));
    sayIfClosed();
    return;
  }
  hideToast(CANT_SEND_CLOSED);
  recorder.clearPreview();
  addMessage((await res.json()) as Message, "Your voice message is in the guestbook.");
});

let deleting: HTMLLIElement | null = null;
list.addEventListener("click", (e) => {
  const remove = (e.target as Element).closest("button.remove");
  if (!remove || !deleteSheet) return;
  deleting = remove.closest("li");
  deleteSheet.showModal();
});
if (deleteSheet) find(deleteSheet, "#gb-delete-cancel").addEventListener("click", () => deleteSheet.close());
deleteSheet?.addEventListener("close", () => {
  const next = deleting?.isConnected ? deleting : null;
  (next?.querySelector<HTMLButtonElement>("button.remove") ?? writeButton).focus();
});
if (deleteSheet) find(deleteSheet, "#gb-delete-confirm").addEventListener("click", async (e) => {
  const item = deleting;
  if (!item) return;
  const res = await whileBusy(e.currentTarget as HTMLButtonElement, () => fetch(`${base}/${item.dataset.id}/delete`, { method: "POST" }).catch(() => null));
  const isGone = res !== null && (res.ok || res.status === 404);
  if (!isGone) {
    statusLine.textContent = "Couldn’t delete the message. Try again.";
    deleteSheet.close();
    return;
  }
  item.remove();
  syncEmpty();
  statusLine.textContent = "Message deleted.";
  deleteSheet.close();
});

const REFRESH_MS = 15000;
setInterval(() => {
  const isIdle = document.hidden || sheet.open || deleteSheet?.open;
  if (!isIdle) loadList(true);
}, REFRESH_MS);

// The guest page's script marks "All photos" as it starts, so this waits until every script has run.
if (isOpen()) addEventListener("DOMContentLoaded", openGuestbook);
