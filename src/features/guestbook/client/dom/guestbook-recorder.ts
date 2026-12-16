import { formatSeconds } from "../_format-seconds";

export type Mode = "write" | "recording" | "review";

const AUDIO_BITS_PER_SECOND = 64000;
const TICK_MS = 250;

type RecorderHost = {
  voiceMax: number;
  recordingType: string | null;
  setMode(mode: Mode): void;
  showNoteError(message: string): void;
  showVoiceError(message: string): void;
};

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function setUpRecorder({ voiceMax, recordingType, setMode, showNoteError, showVoiceError }: RecorderHost) {
  const elapsedText = byId<HTMLElement>("gb-elapsed");
  const preview = byId<HTMLAudioElement>("gb-preview");
  const sendVoice = byId<HTMLButtonElement>("gb-send-voice");
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let discard = false;
  let recording: { blob: Blob; seconds: number } | null = null;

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

  function cancel() {
    discard = true;
    stopRecording();
    releaseMicrophone();
    clearPreview();
  }

  return { start: startRecording, stop: stopRecording, cancel, clearPreview, recording: () => recording };
}
