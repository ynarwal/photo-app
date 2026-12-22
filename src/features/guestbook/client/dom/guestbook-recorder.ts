import { byId } from "../../../../client/dom/find";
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

export function setUpRecorder({ voiceMax, recordingType, setMode, showNoteError, showVoiceError }: RecorderHost) {
  const elapsedText = byId("gb-elapsed");
  const preview = byId("gb-preview", HTMLAudioElement);
  const sendVoice = byId("gb-send-voice", HTMLButtonElement);
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let discard = false;
  // Set while the phone asks for the microphone. Closing the sheet clears it, so a late yes is turned off again.
  let pendingStart: symbol | null = null;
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
    if (pendingStart) return;
    const thisStart = Symbol();
    pendingStart = thisStart;
    showNoteError("");
    showVoiceError("");
    clearPreview();
    const microphone = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (pendingStart !== thisStart) {
      for (const track of microphone?.getTracks() ?? []) track.stop();
      return;
    }
    pendingStart = null;
    if (!microphone) {
      setMode("write");
      showNoteError("Allow the microphone to record a voice message, or write a note instead.");
      return;
    }
    stream = microphone;
    const active = new MediaRecorder(microphone, { mimeType: recordingType!, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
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
    byId("gb-stop", HTMLButtonElement).focus();
  }

  function cancel() {
    pendingStart = null;
    discard = true;
    stopRecording();
    releaseMicrophone();
    clearPreview();
  }

  return { start: startRecording, stop: stopRecording, cancel, clearPreview, recording: () => recording };
}
