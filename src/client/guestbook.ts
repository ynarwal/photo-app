// The Guestbook tab on the event page. It talks to the inline page script through the "guestbook-need-name" event on document.

import { recentTime } from "../comment-format";
import { whileBusy } from "./_busy";

type Message =
  | { id: string; guest_name: string; created_at: number; kind: "note"; body: string }
  | { id: string; guest_name: string; created_at: number; kind: "voice"; duration_s: number };
type Mode = "write" | "recording" | "review";

const RECORDING_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const AUDIO_BITS_PER_SECOND = 64000;
const TICK_MS = 250;
const SPEEDS = [1, 1.5, 2];
const SPEED_KEY = "guestbook-voice-speed";

function savedSpeed(): number {
  const speed = Number(localStorage.getItem(SPEED_KEY));
  return SPEEDS.includes(speed) ? speed : 1;
}

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const section = byId<HTMLElement>("guestbook");
const base = `/e/${section.dataset.token}/guestbook`;
const isHost = section.dataset.host === "1";
const voiceMax = Number(section.dataset.voiceMax);
const tab = byId<HTMLButtonElement>("guestbook-tab");
const tabCount = byId<HTMLElement>("guestbook-tab-count");
const tabsNav = byId<HTMLElement>("tabs");
const list = byId<HTMLOListElement>("gb-list");
const empty = byId<HTMLElement>("gb-empty");
const statusLine = byId<HTMLElement>("gb-status");
const writeButton = byId<HTMLButtonElement>("gb-write");
const sheet = byId<HTMLDialogElement>("gb-sheet");
const sheetTitle = byId<HTMLElement>("gb-sheet-title");
const noteForm = byId<HTMLFormElement>("gb-note-form");
const note = byId<HTMLTextAreaElement>("gb-note");
const count = byId<HTMLElement>("gb-count");
const noteError = byId<HTMLElement>("gb-error");
const sendNote = byId<HTMLButtonElement>("gb-send-note");
const voiceEntry = byId<HTMLElement>("gb-voice-entry");
const recorderPanel = byId<HTMLElement>("gb-recorder");
const reviewPanel = byId<HTMLElement>("gb-review");
const elapsedText = byId<HTMLElement>("gb-elapsed");
const preview = byId<HTMLAudioElement>("gb-preview");
const voiceError = byId<HTMLElement>("gb-voice-error");
const sendVoice = byId<HTMLButtonElement>("gb-send-voice");
const deleteSheet = document.getElementById("gb-delete-sheet") as HTMLDialogElement | null;

const canRecord = typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
const recordingType = canRecord
  ? RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null
  : null;

function formatSeconds(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}


function row(message: Message): HTMLLIElement {
  const item = document.createElement("li");
  item.dataset.id = message.id;
  const meta = document.createElement("div");
  meta.className = "meta";
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = message.guest_name;
  const time = document.createElement("time");
  time.dateTime = new Date(message.created_at).toISOString();
  time.textContent = recentTime(message.created_at, Date.now());
  meta.append(who, time);
  if (isHost) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.setAttribute("aria-label", `Delete message from ${message.guest_name}`);
    remove.innerHTML = byId<HTMLTemplateElement>("gb-delete-icon").innerHTML;
    meta.append(remove);
  }
  item.append(meta);
  if (message.kind === "note") {
    const body = document.createElement("p");
    body.className = "body";
    body.textContent = message.body;
    item.append(body);
    return item;
  }
  const voice = document.createElement("div");
  voice.className = "voice";
  const audio = document.createElement("audio");
  audio.controls = true;
  audio.preload = "none";
  audio.src = `${base}/${message.id}/audio`;
  audio.setAttribute("aria-label", `Voice message from ${message.guest_name}`);
  const length = document.createElement("span");
  length.className = "len";
  length.textContent = formatSeconds(message.duration_s);
  const speed = document.createElement("button");
  speed.type = "button";
  speed.className = "speed";
  const showSpeed = () => {
    audio.playbackRate = savedSpeed();
    speed.textContent = `${savedSpeed()}x`;
    speed.setAttribute("aria-label", `Playback speed ${savedSpeed()}x. Change speed`);
  };
  showSpeed();
  speed.addEventListener("click", () => {
    const next = SPEEDS[(SPEEDS.indexOf(savedSpeed()) + 1) % SPEEDS.length] ?? 1;
    localStorage.setItem(SPEED_KEY, String(next));
    for (const other of list.querySelectorAll<HTMLAudioElement>("audio")) other.playbackRate = next;
    for (const button of list.querySelectorAll<HTMLButtonElement>("button.speed")) {
      button.textContent = `${next}x`;
      button.setAttribute("aria-label", `Playback speed ${next}x. Change speed`);
    }
  });
  // Browsers reset the rate when the source loads.
  audio.addEventListener("loadedmetadata", showSpeed);
  voice.append(audio, speed, length);
  item.append(voice);
  return item;
}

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
  if ((e.target as Element).closest(".tab[data-album]")) closeGuestbook();
});
byId<HTMLInputElement>("pick").addEventListener("change", () => {
  if (isOpen()) tabsNav.querySelector<HTMLButtonElement>('.tab[data-album=""]')?.click();
});

let recorder: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: Blob[] = [];
let startedAt = 0;
let ticker: ReturnType<typeof setInterval> | undefined;
let discard = false;
let recording: { blob: Blob; seconds: number } | null = null;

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
}

function releaseMicrophone() {
  clearInterval(ticker);
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = null;
}

function stopRecording() {
  if (recorder?.state === "recording") recorder.stop();
}

function clearPreview() {
  if (preview.src) URL.revokeObjectURL(preview.src);
  preview.removeAttribute("src");
  recording = null;
}

function tick() {
  const ms = Date.now() - startedAt;
  elapsedText.textContent = formatSeconds(Math.min(voiceMax, Math.floor(ms / 1000)));
  if (ms >= voiceMax * 1000) stopRecording();
}

async function startRecording() {
  showNoteError("");
  showVoiceError("");
  clearPreview();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    setMode("write");
    showNoteError("Allow the microphone to record a voice message, or write a note instead.");
    return;
  }
  const active = new MediaRecorder(stream, { mimeType: recordingType!, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
  recorder = active;
  chunks = [];
  discard = false;
  active.addEventListener("dataavailable", (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  });
  active.addEventListener("stop", () => {
    releaseMicrophone();
    if (discard) return;
    const seconds = Math.max(1, Math.min(voiceMax, Math.round((Date.now() - startedAt) / 1000)));
    const blob = new Blob(chunks, { type: active.mimeType || recordingType! });
    recording = { blob, seconds };
    preview.src = URL.createObjectURL(blob);
    setMode("review");
    sendVoice.focus();
  });
  active.start();
  startedAt = Date.now();
  elapsedText.textContent = formatSeconds(0);
  ticker = setInterval(tick, TICK_MS);
  setMode("recording");
  byId<HTMLButtonElement>("gb-stop").focus();
}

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

function openSheet() {
  showNoteError("");
  showVoiceError("");
  syncCount();
  setMode("write");
  sheet.showModal();
  note.focus();
}

writeButton.addEventListener("click", () => {
  document.dispatchEvent(new CustomEvent("guestbook-need-name", { detail: openSheet }));
});
byId<HTMLButtonElement>("gb-cancel").addEventListener("click", () => sheet.close());
sheet.addEventListener("close", () => {
  discard = true;
  stopRecording();
  releaseMicrophone();
  clearPreview();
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
    return;
  }
  note.value = "";
  addMessage((await res.json()) as Message, "Your note is in the guestbook.");
});

byId<HTMLButtonElement>("gb-record").addEventListener("click", startRecording);
byId<HTMLButtonElement>("gb-stop").addEventListener("click", stopRecording);
byId<HTMLButtonElement>("gb-rerecord").addEventListener("click", startRecording);
byId<HTMLButtonElement>("gb-back").addEventListener("click", () => {
  clearPreview();
  setMode("write");
  note.focus();
});
sendVoice.addEventListener("click", async () => {
  if (!recording) return;
  showVoiceError("");
  sendVoice.disabled = true;
  const res = await fetch(`${base}/voice?duration=${recording.seconds}`, {
    method: "POST",
    headers: { "content-type": recording.blob.type || recordingType! },
    body: recording.blob,
  }).catch(() => null);
  sendVoice.disabled = false;
  if (!res || !res.ok) {
    showVoiceError(await errorText(res, "Couldn’t send your voice message."));
    return;
  }
  addMessage((await res.json()) as Message, "Your voice message is in the guestbook.");
});

let deleting: HTMLLIElement | null = null;
list.addEventListener("click", (e) => {
  const remove = (e.target as Element).closest("button.remove");
  if (!remove || !deleteSheet) return;
  deleting = remove.closest("li");
  deleteSheet.showModal();
});
deleteSheet?.querySelector("#gb-delete-cancel")!.addEventListener("click", () => deleteSheet.close());
deleteSheet?.addEventListener("close", () => {
  const next = deleting?.isConnected ? deleting : null;
  (next?.querySelector<HTMLButtonElement>("button.remove") ?? writeButton).focus();
});
deleteSheet?.querySelector("#gb-delete-confirm")!.addEventListener("click", async (e) => {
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

if (isOpen()) openGuestbook();
